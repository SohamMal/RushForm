"""Sculpts the equestrian statue of Chhatrapati Shivaji Maharaj (original work, no scanned or imported mesh).

The figure is modelled as smooth distance fields (muscles, cloth, face, tack), then turned into one surface.
Units: metres at life size. x = forward, y = up, z = the rider's right.
Usage: python tools/statue/sculpt.py <outDir> [coarse]     then: node tools/statue/pack.mjs <outDir>
"""
import sys
import numpy as np

OUT = sys.argv[1]
COARSE = 2.0 if len(sys.argv) > 2 else 1.0
F = np.float32


class Clay:
    """A block of clay: a distance field on a grid. Each tool only touches its own neighbourhood."""

    def __init__(self, lo, hi, h):
        self.h = h * COARSE
        self.lo = np.array(lo, F)
        self.n = np.ceil((np.array(hi) - self.lo) / self.h).astype(int) + 1
        self.d = np.full(self.n, 1.0, F)
        self.ax = [self.lo[i] + self.h * np.arange(self.n[i], dtype=F) for i in range(3)]

    def region(self, lo, hi):
        a = np.maximum(0, np.floor((np.array(lo) - self.lo) / self.h).astype(int))
        b = np.minimum(self.n, np.ceil((np.array(hi) - self.lo) / self.h).astype(int) + 1)
        if np.any(b <= a):
            return None, None
        s = tuple(slice(a[i], b[i]) for i in range(3))
        X, Y, Z = np.meshgrid(*[self.ax[i][s[i]] for i in range(3)], indexing='ij', sparse=True)
        return s, (X, Y, Z)

    def add(self, shape, k=0.03):
        f, lo, hi = shape
        m = k + 0.06
        s, p = self.region(np.array(lo) - m, np.array(hi) + m)
        if s is None:
            return self
        v, d = f(*p), self.d[s]
        if k > 0:
            t = np.maximum(k - np.abs(d - v), 0) / k
            self.d[s] = np.minimum(d, v) - t * t * k * 0.25
        else:
            self.d[s] = np.minimum(d, v)
        return self

    def cut(self, shape, k=0.01):
        f, lo, hi = shape
        s, p = self.region(np.array(lo) - k - 0.03, np.array(hi) + k + 0.03)
        if s is None:
            return self
        v, d = -f(*p), self.d[s]
        t = np.maximum(k - np.abs(d - v), 0) / k
        self.d[s] = np.maximum(d, v) + t * t * k * 0.25
        return self

    def layer(self, base, thick, where, lo, hi, k=0.006):
        """A strap or cloth lying on `base`: everything within `thick` of it where `where` < 0."""
        s, p = self.region(lo, hi)
        if s is None:
            return self
        v = np.maximum(base[s] - thick, where(*p))
        d = self.d[s]
        t = np.maximum(k - np.abs(d - v), 0) / k
        self.d[s] = np.minimum(d, v) - t * t * k * 0.25
        return self

    def carve(self, f, lo, hi):
        """Push the surface in and out by f(x, y, z) metres (folds, hair, veins)."""
        s, p = self.region(lo, hi)
        if s is not None:
            self.d[s] = self.d[s] + f(*p)
        return self


def ease(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def egg(c, r, rot=None):
    """Ellipsoid; rot = (about z, about y, about x) in radians."""
    c, r = np.array(c, F), np.array(r, F)
    R = np.eye(3, dtype=F)
    if rot:
        a, b, g = rot
        Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
        Ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
        Rx = np.array([[1, 0, 0], [0, np.cos(g), -np.sin(g)], [0, np.sin(g), np.cos(g)]])
        R = (Ry @ Rx @ Rz).astype(F)
    e = np.sqrt(((R * r) ** 2).sum(1))

    def f(X, Y, Z):
        x, y, z = X - c[0], Y - c[1], Z - c[2]
        u = [(R[0, i] * x + R[1, i] * y + R[2, i] * z) for i in range(3)]
        k0 = np.sqrt(sum((u[i] / r[i]) ** 2 for i in range(3)))
        k1 = np.sqrt(sum((u[i] / r[i] ** 2) ** 2 for i in range(3)))
        return (k0 * (k0 - 1) / np.maximum(k1, 1e-5)).astype(F)
    return f, c - e, c + e


def cone(a, b, ra, rb):
    """Flat-ended cone from a (radius ra) to b (radius rb)."""
    a, b = np.array(a, F), np.array(b, F)
    L = float(np.linalg.norm(b - a)); u = (b - a) / L
    s = np.cos(np.arctan2(rb - ra, L))

    def f(X, Y, Z):
        x, y, z = X - a[0], Y - a[1], Z - a[2]
        t = x * u[0] + y * u[1] + z * u[2]
        q = np.sqrt(np.maximum(x * x + y * y + z * z - t * t, 0))
        return np.maximum((q - ra - (rb - ra) * t / L) * s, np.maximum(-t, t - L)).astype(F)
    m = max(ra, rb)
    return f, np.minimum(a, b) - m, np.maximum(a, b) + m


def spline(p, n):
    """Smooth curve through points (rows may carry radius etc.)."""
    p = np.array(p, float)
    if len(p) < 3:
        return np.array([p[0] + (p[-1] - p[0]) * t for t in np.linspace(0, 1, n)])
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(q) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = q[i - 1], q[i], q[i + 1], q[i + 2]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-1]])


def tube(p, n=5, flat=1.0):
    """Limb along a smooth curve of (x, y, z, radius). `flat` squashes it across z."""
    q = spline(p, n).astype(F)
    r = np.maximum(q[:, 3], 0.0005)

    def f(X, Y, Z):
        best = None
        for i in range(len(q) - 1):
            a, b = q[i, :3], q[i + 1, :3]
            d = b - a
            d2 = np.array([d[0], d[1], d[2] / flat])
            L = max(float(d2 @ d2), 1e-9)
            x, y, z = X - a[0], Y - a[1], (Z - a[2]) / flat
            t = np.clip((x * d2[0] + y * d2[1] + z * d2[2]) / L, 0, 1)
            v = np.sqrt((x - t * d2[0]) ** 2 + (y - t * d2[1]) ** 2 + (z - t * d2[2]) ** 2) - (r[i] + (r[i + 1] - r[i]) * t)
            best = v if best is None else np.minimum(best, v)
        return (best * min(1.0, 0.4 + 0.6 * flat)).astype(F)
    m = r.max()
    return f, q[:, :3].min(0) - m, q[:, :3].max(0) + m


def both(fn):
    for z in (-1, 1):
        fn(z)


# ------------------------------------------------------------------ horse

def horse():
    c = Clay((-1.62, -0.03, -0.46), (1.66, 2.62, 0.46), 0.0095)
    # Trunk.
    c.add(tube([(0.80, 1.28, 0, .25), (0.5, 1.28, 0, .345), (0.1, 1.24, 0, .37), (-0.3, 1.28, 0, .35), (-0.62, 1.36, 0, .33), (-0.86, 1.36, 0, .24)], 6, 0.80), 0.05)
    c.add(egg((0.38, 1.54, 0), (.30, .13, .10)), 0.12)
    c.add(egg((-0.62, 1.50, 0), (.36, .20, .23)), 0.12)

    def side(z):
        c.add(egg((0.53, 1.33, z * .185), (.15, .36, .115), (-0.42, 0, 0)), 0.07)          # shoulder blade
        c.add(egg((0.60, 1.14, z * .205), (.17, .13, .10), (0.5, 0, 0)), 0.05)              # triceps
        c.add(egg((0.86, 1.22, z * .105), (.13, .17, .115)), 0.05)                          # breast
        c.add(egg((-0.70, 1.26, z * .165), (.24, .33, .150), (0.25, 0, 0)), 0.07)           # haunch
        c.add(egg((-0.46, 1.10, z * .205), (.14, .18, .085), (-0.5, 0, 0)), 0.06)           # stifle
        c.add(egg((-0.90, 1.18, z * .125), (.10, .27, .100), (0.12, 0, 0)), 0.09)            # hamstring
        c.add(egg((0.0, 1.22, z * .25), (.34, .22, .06)), 0.08)                             # ribs
    both(side)
    # Neck: deep at the base, arched crest, clean throat.
    c.add(tube([(0.46, 1.42, 0, .27), (0.72, 1.68, 0, .235), (0.93, 1.97, 0, .172), (1.03, 2.22, 0, .128), (1.10, 2.33, 0, .105)], 7, 0.62), 0.11)
    c.add(tube([(0.30, 1.60, 0, .06), (0.50, 1.86, 0, .085), (0.72, 2.14, 0, .085), (0.92, 2.36, 0, .075), (1.08, 2.43, 0, .05)], 7, 0.65), 0.10)
    both(lambda z: c.add(tube([(0.74, 1.40, z * .10, .05), (0.90, 1.72, z * .085, .05), (1.03, 2.04, z * .06, .035)], 6), 0.06))
    # Head, tucked: long wedge, round jaw, tapered muzzle.
    c.add(tube([(1.08, 2.36, 0, .098), (1.20, 2.26, 0, .112), (1.31, 2.09, 0, .088), (1.375, 1.94, 0, .068), (1.405, 1.865, 0, .064)], 7, 0.72), 0.04)
    c.add(egg((1.368, 1.825, 0), (.040, .030, .034), (-0.7, 0, 0)), 0.02)                    # lower lip
    c.add(tube([(1.13, 2.36, 0, .05), (1.27, 2.25, 0, .042), (1.40, 2.02, 0, .032), (1.46, 1.89, 0, .03)], 6, 0.8), 0.04)  # nose bone

    def face(z):
        c.add(egg((1.135, 2.185, z * .052), (.112, .120, .040), (-0.9, 0, 0)), 0.018)
        c.add(tube([(1.20, 2.20, z * .075, .012), (1.30, 2.06, z * .062, .010), (1.35, 1.97, z * .05, .006)], 5), 0.03)
        c.add(egg((1.215, 2.315, z * .068), (.040, .024, .018), (-0.9, 0, 0)), 0.02)         # brow
        c.cut(egg((1.232, 2.278, z * .088), (.028, .020, .016), (-0.9, 0, 0)), 0.012)
        c.add(egg((1.230, 2.280, z * .072), (.020, .020, .016)), 0.004)                      # eye
        c.add(egg((1.450, 1.885, z * .036), (.026, .034, .018), (-0.9, 0, 0)), 0.02)
        c.cut(egg((1.468, 1.888, z * .046), (.010, .020, .012), (-0.7, 0, 0)), 0.01)         # nostril
        c.cut(tube([(1.435, 1.822, z * .05, .004), (1.385, 1.858, z * .055, .004), (1.355, 1.90, z * .06, .002)], 4), 0.012)  # mouth
        c.add(tube([(1.075, 2.41, z * .050, .030), (1.085, 2.49, z * .062, .030), (1.115, 2.585, z * .052, .004)], 5), 0.02)  # ear
        c.cut(tube([(1.115, 2.46, z * .066, .011), (1.125, 2.55, z * .060, .004)], 4), 0.01)
    both(face)

    # Legs. Points run from the body to the hoof.
    def leg(p, k=0.05):
        c.add(tube(p, 5, 0.86), k)

    def hoof(x, y, z, a):
        c.add(cone((x - .012, y + .062, z), (x + .022, y - .035, z), .050, .074), 0.010)
        c.cut((lambda X, Y, Z: (Y + 0 * X + 0 * Z).astype(F), (x - .12, -.05, z - .12), (x + .14, .0, z + .12)), 0.002)
        c.add(egg((x - .020, y + .066, z), (.054, .016, .050), (-.35, 0, 0)), 0.010)

    def joint(x, y, z, r):
        c.add(egg((x, y, z), (r * 1.12, r * 1.2, r * .95)), 0.03)
    # Near fore, planted (rider's left).
    z = -.165
    leg([(0.58, 1.10, z, .115), (0.60, 0.92, z, .092), (0.60, 0.70, z, .058), (0.605, 0.62, z, .058)])
    leg([(0.605, 0.62, z, .052), (0.595, 0.50, z, .040), (0.59, 0.30, z, .036), (0.59, 0.215, z, .044), (0.625, 0.12, z, .040)], 0.03)
    joint(0.612, 0.615, z, .052); joint(0.585, 0.20, z, .043); hoof(0.64, 0.035, z, 0.4)
    c.add(tube([(0.572, 0.54, z, .016), (0.555, 0.38, z, .016), (0.560, 0.24, z, .02)], 5), 0.012)
    # Off fore, lifted high.
    z = .165
    leg([(0.62, 1.12, z, .125), (0.80, 1.06, z, .098), (0.98, 1.00, z, .064), (1.06, 0.97, z, .058)])
    leg([(1.06, 0.965, z, .054), (1.03, 0.87, z, .041), (0.96, 0.69, z, .036), (0.925, 0.61, z, .044), (0.845, 0.56, z, .040)], 0.03)
    joint(1.065, 0.965, z, .054); joint(0.925, 0.605, z, .043)
    c.add(cone((0.838, 0.563, z), (0.742, 0.548, z), .049, .072), 0.010); c.add(egg((0.838, 0.563, z), (.016, .052, .050), (.15, 0, 0)), 0.010)
    c.add(tube([(1.0, 0.89, z, .016), (0.925, 0.74, z, .016), (0.895, 0.63, z, .02)], 5), 0.012)
    # Hind legs: one under the body, one pushing back.
    for z, dx in ((.175, 0.20), (-.175, -0.05)):
        leg([(-0.60 + dx * .3, 1.18, z, .190), (-0.64 + dx * .6, 0.94, z, .130), (-0.76 + dx * .95, 0.70, z, .066), (-0.84 + dx, 0.58, z, .058)], 0.10)
        leg([(-0.845 + dx, 0.58, z, .054), (-0.835 + dx, 0.46, z, .044), (-0.82 + dx, 0.30, z, .040), (-0.81 + dx, 0.215, z, .047), (-0.765 + dx, 0.12, z, .042)], 0.03)
        joint(-0.83 + dx, 0.575, z, .055); joint(-0.815 + dx, 0.20, z, .045); hoof(-0.75 + dx, 0.035, z, 0.4)
        c.add(tube([(-0.72 + dx * .9, 0.90, z, .034), (-0.83 + dx, 0.74, z, .020), (-0.895 + dx, 0.615, z, .024)], 5), 0.03)  # hock tendon
        c.add(tube([(-0.875 + dx, 0.55, z, .016), (-0.865 + dx, 0.36, z, .016), (-0.845 + dx, 0.24, z, .02)], 5), 0.012)
    skin = c.d.copy()

    # Mane: overlapping locks falling on the near side, and a forelock. Tail: long twisting strands.
    rng = np.random.default_rng(4)
    crest = spline([(0.34, 1.66, 0), (0.52, 1.93, 0), (0.73, 2.205, 0), (0.92, 2.42, 0), (1.07, 2.475, 0)], 10)
    for j, z in enumerate((-1, 1)):
        for i in range(1 + j, len(crest) - 1):
            x, y, _ = crest[i]
            low = 1 - i / len(crest)                    # the neck is thicker towards the withers
            L = (.30 if z < 0 else .10) * (0.8 + rng.random() * 0.45) * (.8 + .4 * low)
            w, b = (rng.random() - .5) * .05, .098 + .075 * low
            c.add(tube([(x, y + .006, 0, .022), (x - .015, y - .035, z * b * .62, .024), (x - .050 + w, y - L * .55, z * (b + .012), .020), (x - .030 + w * 1.6, y - L * .85, z * (b + .020), .013), (x - .065 + w * 2.2, y - L * 1.05, z * (b + .012), .002)], 4), 0.007)
    for z in (-.02, .0, .02):
        c.add(tube([(1.09, 2.46, z * .5, .024), (1.18, 2.40, z, .018), (1.245, 2.30, z * 1.4, .004)], 4), 0.01)
    for i in range(22):
        a, r = rng.random() * 6.28, np.sqrt(rng.random())
        z, b = np.cos(a) * r, np.sin(a) * r
        L = .50 + rng.random() * .28
        c.add(tube([(-1.02, 1.44 + b * .03, z * .03, .032), (-1.19, 1.43 + b * .05, z * .055, .030), (-1.31 - b * .06, 1.18, z * .085, .030), (-1.32 - b * .075, .90, z * .095, .024), (-1.38 - b * .06 + rng.random() * .05, L, z * .06, .003)], 5), 0.012)

    # Tack: bridle, breast collar, crupper, girth; caparison under the saddle.
    def band(nx, ny, off, w):
        return lambda X, Y, Z: np.abs(nx * X + ny * Y - off) - w
    h = ((1.0, 1.74, -.2), (1.56, 2.62, .2))

    def around(px, py, qx, qy, w, t=.011):
        d = np.hypot(qx - px, qy - py)
        nx, ny = -(qy - py) / d, (qx - px) / d
        ux, uy = (qx - px) / d, (qy - py) / d
        f = lambda X, Y, Z: np.maximum(np.abs(nx * (X - px) + ny * (Y - py)) - w, np.abs(ux * (X - (px + qx) / 2) + uy * (Y - (py + qy) / 2)) - d / 2 - .03)
        c.layer(skin, t, f, *h)
    around(1.255, 1.985, 1.445, 2.075, .010)           # noseband
    around(1.10, 2.275, 1.235, 2.395, .010)            # browband
    around(1.135, 2.385, 1.345, 1.955, .0095, .010)    # cheek strap
    both(lambda z: (c.add(egg((1.335, 1.975, z * .064), (.020, .020, .010)), 0.003), c.add(egg((1.175, 2.33, z * .088), (.022, .022, .010)), 0.003)))
    c.add(egg((1.235, 2.365, 0), (.022, .030, .020)), 0.004)
    # Breast collar with hanging drops.
    c.layer(skin, .016, lambda X, Y, Z: np.maximum(np.abs(Y - 1.36 + (X - .5) * .16) - .028, .30 - X), (.28, 1.15, -.46), (1.2, 1.6, .46))
    for a in np.linspace(-1.25, 1.25, 13):
        x, z = .62 + np.cos(a) * .375, np.sin(a) * .285
        c.add(egg((x - .004, 1.285 + (.62 - x) * .14, z), (.017, .034, .017)), 0.004)
    # Crupper strap over the croup and down the haunches.
    c.layer(skin, .013, lambda X, Y, Z: np.maximum(np.maximum(np.abs(Z) - .016, X + .34), 1.3 - Y), (-1.1, 1.3, -.1), (-.3, 1.8, .1))
    c.layer(skin, .013, lambda X, Y, Z: np.maximum(np.maximum(np.abs(X + .68 - (Y - 1.4) * .35) - .016, 1.16 - Y), -1.0 - X), (-1.0, 1.1, -.46), (-.4, 1.8, .46))
    # Caparison: cloth over the back with a deep embroidered hem.
    hem = lambda X, Z: 1.015 + .028 * np.abs(np.sin((X + .42) * 11.2))
    cloth = lambda X, Y, Z: np.maximum(np.maximum(np.abs(X + .02 + (1.3 - Y) * .05) - .43, hem(X, Z) - Y), -(Y - .9))
    c.layer(skin, .020, cloth, (-.55, .95, -.46), (.55, 1.75, .46), 0.004)
    border = lambda X, Y, Z: np.maximum(cloth(X, Y, Z), -np.maximum(np.abs(X + .02 + (1.3 - Y) * .05) - .385, hem(X, Z) + .05 - Y))
    c.layer(skin, .028, border, (-.55, .95, -.46), (.55, 1.75, .46), 0.003)
    for i in range(15):
        x = -.41 + i * .056
        both(lambda z: c.add(egg((x, 1.135, z * .318), (.014, .014, .02)), 0.003))
    # Saddle: pad, pommel and cantle.
    c.add(egg((-.02, 1.655, 0), (.30, .065, .19)), 0.03)
    c.add(egg((.245, 1.715, 0), (.045, .085, .10), (-.25, 0, 0)), 0.03)
    c.add(egg((-.29, 1.725, 0), (.045, .085, .17), (.3, 0, 0)), 0.03)
    # Muscle and vein relief on bare hide only.
    c.carve(lambda X, Y, Z: -.0022 * np.sin(X * 26 + np.sin(Y * 19) * 1.5) * np.sin(Y * 21 + 1) * ease(Y, .9, 1.1) * (1 - ease(Y, 1.5, 1.6)) * ease(np.abs(X), .50, .62), (-1.05, .9, -.46), (1.0, 1.6, .46))
    return c


# ------------------------------------------------------------------ rider (head is separate and finer)

SH_R, EL_R, HA_R = (0.00, 2.365, .215), (.150, 2.215, .440), (.360, 2.400, .520)
SH_L, EL_L, HA_L = (0.00, 2.365, -.215), (.055, 2.075, -.335), (.335, 2.02, -.085)


def fist(c, x, y, z, ang, s):
    """Closed hand round a grip running along `ang` in the x-y plane."""
    ca, sa = np.cos(ang), np.sin(ang)
    c.add(egg((x, y, z), (.046, .040, .032), (ang, 0, 0)), 0.012)
    for i in range(4):
        t = -.033 + i * .022
        px, py = x + ca * t, y + sa * t
        nx, ny = -sa, ca
        c.add(tube([(px - nx * .022, py - ny * .022, z + s * .026, .0125), (px + nx * .026, py + ny * .026, z + s * .030, .0125), (px + nx * .038, py + ny * .038, z - s * .004, .012), (px + nx * .022, py + ny * .022, z - s * .026, .010)], 3), 0.004)
    c.add(tube([(x - ca * .03, y - sa * .03, z - s * .022, .014), (x + ca * .012 + sa * -.0, y + sa * .012, z - s * .036, .0125), (x + ca * .040, y + sa * .040, z - s * .026, .010)], 3), 0.006)


def rider():
    c = Clay((-.52, .92, -.58), (.68, 2.62, .66), 0.0062)
    # Torso under an angarkha.
    c.add(tube([(-.02, 1.80, 0, .165), (0, 1.95, 0, .150), (.015, 2.12, 0, .165), (.015, 2.27, 0, .168), (0, 2.37, 0, .120)], 6, 1.12), 0.04)
    c.add(egg((.070, 2.22, 0), (.105, .17, .165)), 0.07)
    c.add(egg((-.085, 2.28, 0), (.07, .14, .17)), 0.05)
    c.add(tube([(-.01, 2.40, -.17, .055), (-.005, 2.435, 0, .062), (-.01, 2.40, .17, .055)], 6), 0.05)
    c.add(tube([(0, 2.40, 0, .066), (.022, 2.54, 0, .058)], 4), 0.03)
    # Seat and thighs.
    c.add(egg((-.07, 1.79, 0), (.18, .12, .20)), 0.05)

    def thigh(z):
        c.add(tube([(-.02, 1.80, z * .12, .120), (.14, 1.72, z * .255, .110), (.315, 1.555, z * .365, .082), (.345, 1.50, z * .378, .072)], 6), 0.05)
        c.add(tube([(.345, 1.50, z * .378, .068), (.285, 1.36, z * .400, .071), (.225, 1.20, z * .402, .050), (.205, 1.10, z * .400, .043)], 6), 0.02)
        # Boot with turned-up toe, spur and stirrup.
        c.add(tube([(.205, 1.10, z * .400, .046), (.215, 1.045, z * .402, .044), (.30, 1.02, z * .412, .040), (.385, 1.022, z * .425, .030), (.425, 1.055, z * .430, .010)], 5), 0.02)
        c.add(egg((.175, 1.035, z * .40), (.040, .036, .036)), 0.02)
        c.add(tube([(.24, .985, z * .355, .010), (.31, .978, z * .41, .012), (.33, .985, z * .475, .010)], 4), 0.004)
        c.add(tube([(.275, .985, z * .350, .009), (.300, 1.10, z * .352, .008), (.300, 1.165, z * .405, .009), (.300, 1.10, z * .462, .008), (.295, .985, z * .472, .009)], 5), 0.004)
        c.add(tube([(.300, 1.165, z * .405, .010), (.275, 1.42, z * .352, .010)], 3), 0.004)
        c.layer(c.d.copy(), .010, lambda X, Y, Z: np.abs(Y - 1.335 + (X - .28) * .3) - .016, (.1, 1.2, min(z * .28, z * .52)), (.5, 1.5, max(z * .28, z * .52)))
    both(thigh)

    # Skirt of the coat: one wide cloth from the sash over the thighs, falling down the horse's sides.
    def skirt(z):
        c.add(tube([(-.03, 1.86, z * .10, .140), (.09, 1.765, z * .255, .140), (.215, 1.64, z * .345, .118), (.285, 1.560, z * .378, .098)], 6), 0.05)
        for i in range(12):
            t = i / 11
            x = -.24 + t * .50
            top = 1.84 - .12 * t
            out = .345 + .060 * np.sin(t * 2.4)
            hem = 1.30 + .05 * abs(t - .45) + .012 * (i % 2)
            c.add(tube([(-.06 + t * .13, top, z * (.12 + t * .10), .10), (x * .7, 1.66, z * (.27 + t * .075), .055), (x * .92, 1.48, z * out, .032), (x, hem, z * (out + .028 + .010 * (i % 2)), .017)], 6), 0.035)
    both(skirt)
    c.add(tube([(-.12, 1.86, 0, .13), (-.25, 1.79, 0, .085), (-.37, 1.755, 0, .045)], 5, 1.9), 0.05)
    # Pleats fan out from the waist and deepen towards the hem.
    def pleat(X, Y, Z):
        a = np.arctan2(X + .01, 2.06 - Y)
        w = np.sin(a * 34 + 1.2 * np.sin(Y * 9)) + .35 * np.sin(a * 71 + 1)
        return .0062 * w * ease(1.90 - Y, 0, .30) * (1 - ease(X, .20, .36) * ease(Y, 1.50, 1.60)) * ease(np.abs(Z), .05, .14) * ease(Y, 1.25, 1.29) * (1 - ease(X, .27, .33))
    c.carve(pleat, (-.45, 1.24, -.56), (.36, 1.92, .56))

    # Arms: full sleeves, gathered at the wrist.
    def sleeve(S, E, H, z):
        S, E, H = map(np.array, (S, E, H))
        c.add(egg(S + (0, -.005, 0), (.085, .085, .080)), 0.04)
        c.add(tube([(*S, .078), (*(S * .5 + E * .5), .073), (*E, .062)], 6), 0.04)
        c.add(tube([(*E, .062), (*(E * .6 + H * .4), .058), (*(E * .22 + H * .78), .037), (*(E * .12 + H * .88), .030)], 6), 0.02)
        for a, b, n, amp in ((S, E, 2.6, .0040), (E, E * .22 + H * .78, 4.6, .0045)):
            d = (b - a) / np.linalg.norm(b - a)
            L = np.linalg.norm(b - a)
            lo, hi = np.minimum(a, b) - .10, np.maximum(a, b) + .10
            c.carve(lambda X, Y, Z: amp * np.sin(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / L * n * 6.28 + np.sin(Y * 23 + X * 17 + Z * 20) * 2.4)
                    * ease((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2], .03, .09) * (1 - ease((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2], L - .03, L + .02)) * ease(np.abs(Z), .16, .24), lo, hi)
        w = E * .16 + H * .84
        d = (H - E) / np.linalg.norm(H - E)
        for t in (-.014, .008):                                                              # kada (bangles)
            p = w + d * t
            c.add((lambda p: (lambda X, Y, Z: (np.hypot(np.sqrt(np.maximum((X - p[0]) ** 2 + (Y - p[1]) ** 2 + (Z - p[2]) ** 2 - ((X - p[0]) * d[0] + (Y - p[1]) * d[1] + (Z - p[2]) * d[2]) ** 2, 0)) - .034, (X - p[0]) * d[0] + (Y - p[1]) * d[1] + (Z - p[2]) * d[2]) - .0075).astype(F), p - .05, p + .05))(p), 0.003)
        m = S * .42 + E * .58
        c.add(egg(m + np.array((.06, .02, z * .035)), (.020, .026, .020)), 0.006)              # bazuband jewel
    sleeve(SH_R, EL_R, HA_R, 1)
    sleeve(SH_L, EL_L, HA_L, -1)
    coat = c.d.copy()

    # Folds across the chest, the crossed front, collar and sash.
    c.carve(lambda X, Y, Z: .0038 * np.sin((Y * .8 + Z * 1.1 - X * .5) * 46 + np.sin(Z * 19 + Y * 11) * 1.6) * ease(Y, 1.96, 2.03) * (1 - ease(Y, 2.20, 2.32)) * (np.abs(Z) < .2), (-.22, 1.94, -.2), (.25, 2.34, .2))
    c.layer(coat, .010, lambda X, Y, Z: np.maximum(np.maximum(np.abs((Y - 2.18) * .55 + (Z + .02)) - .015, -X), np.abs(Y - 2.21) - .21), (0, 1.95, -.2), (.25, 2.45, .2))
    c.layer(coat, .022, lambda X, Y, Z: np.abs(Y - 1.935 + X * .10) - .052, (-.25, 1.84, -.25), (.25, 2.03, .25), 0.008)
    for i, o in enumerate((-.030, -.008, .014, .036)):
        c.layer(coat, .030, lambda X, Y, Z: np.abs(Y - 1.935 + X * .10 - o + .010 * np.sin(Z * 12 + i)) - .0075, (-.25, 1.84, -.25), (.25, 2.03, .25), 0.006)
    for dx, L in ((0, .22), (.022, .17)):                                                    # sash ends
        c.add(tube([(.165 + dx * .3, 1.925, -.075 - dx, .020), (.200, 1.86, -.10 - dx, .024), (.205, 1.93 - L, -.135 - dx * 1.5, .030), (.205, 1.91 - L, -.14 - dx * 1.5, .022)], 4), 0.008)
    # Pearl strings, falling in three curves, with a pendant.
    for L, r in ((.17, .0085), (.27, .0090)):
        n = int(L * 110)
        for i in range(n):
            t = i / (n - 1) * 2 - 1
            z, y = t * (.085 + L * .10), 2.43 - L * (1 - t * t) ** .8
            x = .20
            ix, iy, iz = [int(round((v - c.lo[j]) / c.h)) for j, v in enumerate((x, y, z))]
            row = coat[:, iy, iz]
            while ix > 0 and row[ix] > .004:
                ix -= 1
            c.add(egg((c.lo[0] + ix * c.h, y, z), (r, r, r)), 0.0025)
        if L > .2:
            c.add(egg((.212 if L < .3 else .205, 2.425 - L - .022, 0), (.014, .024, .020)), 0.004)
    c.add(cone((.004, 2.440, 0), (.022, 2.512, 0), .088, .074), 0.012)
    c.add(tube([(.094, 2.505, 0, .008), (.02, 2.516, .074, .008), (-.052, 2.512, 0, .008), (.02, 2.516, -.074, .008), (.094, 2.505, 0, .008)], 6), 0.004)
    c.layer(coat, .011, lambda X, Y, Z: np.abs(Y - 2.335 - np.abs(Z) * .18) - .012, (-.2, 2.28, -.21), (.25, 2.42, .21), 0.003)
    for j in range(7):                                                                        # tie cords down the front
        c.add(egg((.178 - abs(j - 3) * .003, 2.30 - j * .045, .052 + j * .006), (.010, .008, .020)), 0.004)
    # Shield on the back: domed, with rim and four bosses.
    sx, sy = -.215, 2.16
    R = .205
    ca, sa = np.cos(.16), np.sin(.16)

    def shield(X, Y, Z):
        u = (X - sx) * ca + (Y - sy) * sa
        v = -(X - sx) * sa + (Y - sy) * ca
        q = np.sqrt(v * v + Z * Z)
        s = u + .055 * (1 - (q / R) ** 2)
        body = np.maximum(np.abs(s) - .009, q - R)
        rim = np.hypot(q - R, u) - .013
        return np.minimum(body, rim).astype(F)
    c.add((shield, (sx - .12, sy - .25, -.23), (sx + .10, sy + .25, .23)), 0.004)
    for a in (.785, 2.356, 3.927, 5.498):
        v, z = np.sin(a) * .095, np.cos(a) * .095
        c.add(egg((sx - .048 * ca - v * sa, sy + v * ca - .048 * sa, z), (.018, .020, .020)), 0.004)
    c.add(egg((sx - .062, sy - .009, 0), (.022, .030, .030)), 0.006)
    c.layer(coat, .010, lambda X, Y, Z: np.maximum(np.abs((Y - 2.20) * .62 - Z) - .013, 2.0 - Y), (-.25, 1.95, -.25), (.25, 2.46, .25), 0.003)
    # Scabbard on the left hip.
    c.add(tube([(.16, 1.92, -.205, .024), (.0, 1.80, -.325, .022), (-.20, 1.62, -.405, .021), (-.40, 1.50, -.425, .017), (-.47, 1.485, -.425, .011)], 6, 0.7), 0.005)
    c.add(egg((-.455, 1.487, -.425), (.026, .017, .015)), 0.004)
    # Hands.
    fist(c, HA_R[0], HA_R[1], HA_R[2], 1.0, 1)
    fist(c, HA_L[0], HA_L[1], HA_L[2], 0.15, -1)
    return c


def sword():
    """Talwar in the right hand: disc pommel, cross guard, knuckle bow and a long curved blade."""
    c = Clay((.22, 2.22, .42), (1.30, 3.36, .62), 0.0052)
    x, y, z = HA_R
    d = np.array((np.cos(1.0), np.sin(1.0)))
    n = np.array((-d[1], d[0]))
    P = lambda a, b=0.0: (x + d[0] * a + n[0] * b, y + d[1] * a + n[1] * b, z)
    c.add(tube([(*P(-.075), .012), (*P(0), .015), (*P(.065), .012)], 4), 0.004)
    px, py, _ = P(-.085)
    c.add(egg((px, py, z), (.010, .040, .040), (1.0, 0, 0)), 0.004)
    c.add(egg((*P(-.102)[:2], z), (.016, .013, .013), (1.0, 0, 0)), 0.004)
    c.add(tube([(*P(.068, -.062), .011), (*P(.072), .013), (*P(.068, .062), .011)], 4), 0.004)
    both(lambda s: c.add(egg((*P(.066, s * .068)[:2], z), (.014, .014, .014)), 0.004))
    c.add(tube([(*P(.066, -.060), .006), (*P(.0, -.078), .006), (*P(-.080, -.030), .006)], 5), 0.003)
    # Blade: thin diamond section, curving back towards the tip.
    q = spline([(*P(.07)[:2], .021), (*P(.35, -.018)[:2], .021), (*P(.62, -.005)[:2], .020), (*P(.82, .035)[:2], .015), (*P(.96, .085)[:2], .001)], 9)

    def blade(X, Y, Z):
        best = None
        for i in range(len(q) - 1):
            a, b = q[i, :2], q[i + 1, :2]
            e = b - a
            L = e @ e
            t = np.clip(((X - a[0]) * e[0] + (Y - a[1]) * e[1]) / L, 0, 1)
            w = q[i, 2] + (q[i + 1, 2] - q[i, 2]) * t
            r = np.hypot(X - a[0] - t * e[0], Y - a[1] - t * e[1])
            v = (r + np.abs(Z - z) * 2.2 - w) * .41
            best = v if best is None else np.minimum(best, v)
        return best.astype(F)
    c.add((blade, (q[:, 0].min() - .03, q[:, 1].min() - .03, z - .02), (q[:, 0].max() + .03, q[:, 1].max() + .03, z + .02)), 0.003)
    return c


def reins():
    c = Clay((.22, 1.88, -.24), (1.42, 2.22, .24), 0.0062)
    for s in (-1, 1):
        c.add(tube([(1.335, 1.975, s * .070, .008), (1.10, 1.935, s * .150, .009), (.80, 1.965, s * .170, .009), (.52, 1.985, s * .02 - .05, .009), (HA_L[0] + .02, HA_L[1], HA_L[2], .009)], 7, 0.8), 0.003)
    return c


# ------------------------------------------------------------------ head and jiretop

HEAD = np.array((.055, 2.655, 0.0))


def head():
    """Built about the centre of the skull, then moved to HEAD. Face looks along +x. Chin at y = -.125."""
    c = Clay((-.22, -.235, -.145), (.20, .34, .145), 0.0026)
    c.add(egg((-.018, .035, 0), (.098, .095, .077)), 0.02)
    c.add(egg((.030, -.030, 0), (.066, .085, .062)), 0.04)
    c.add(tube([(-.028, -.17, 0, .054), (-.012, -.075, 0, .052)], 4), 0.03)
    both(lambda z: c.add(tube([(-.012, -.030, z * .064, .016), (.018, -.085, z * .048, .018), (.064, -.110, z * .014, .018)], 5), 0.03))  # jaw
    c.add(egg((.072, -.107, 0), (.020, .019, .022)), 0.022)                                       # chin
    both(lambda z: c.add(egg((.056, -.012, z * .043), (.023, .017, .021), (-.2, 0, 0)), 0.028))      # cheekbones
    # Brow, sockets, eyes.
    c.add(tube([(.058, .040, -.048, .010), (.080, .045, -.020, .011), (.083, .041, 0, .010), (.080, .045, .020, .011), (.058, .040, .048, .010)], 5), 0.020)

    def eye(z):
        c.cut(egg((.094, .020, z * .031), (.022, .0150, .022)), 0.014)
        c.add(egg((.0615, .0195, z * .0305), (.0165, .0150, .0165)), 0.0015)
        c.add(tube([(.0700, .0185, z * .0130, .0025), (.0790, .0310, z * .0250, .0032), (.0760, .0305, z * .0370, .0030), (.0630, .0200, z * .0490, .0026)], 5), 0.003)   # upper lid
        c.add(tube([(.0700, .0165, z * .0135, .0020), (.0765, .0085, z * .0260, .0022), (.0725, .0095, z * .0370, .0022), (.0630, .0180, z * .0485, .0020)], 5), 0.003)   # lower lid
        c.cut(egg((.0800, .0200, z * .0305), (.0062, .0056, .0056)), 0.0012)                           # pupil
        c.add(tube([(.0905, .0440, z * .0100, .0040), (.0890, .0510, z * .0260, .0046), (.0740, .0500, z * .0430, .0036), (.0600, .0410, z * .0540, .0016)], 5), 0.004)   # eyebrow
    both(eye)
    # Long straight nose with a slight arch.
    c.add(tube([(.080, .040, 0, .0095), (.0975, .018, 0, .0095), (.1085, -.006, 0, .0105), (.1125, -.0225, 0, .0115)], 6), 0.010)
    both(lambda z: c.add(egg((.0965, -.0270, z * .0125), (.0125, .0085, .0075)), 0.006))
    both(lambda z: c.cut(egg((.1035, -.0345, z * .0075), (.0055, .0030, .0035)), 0.003))
    # Mouth.
    c.add(tube([(.074, -.062, -.021, .0035), (.0885, -.0585, -.007, .0055), (.0885, -.0585, .007, .0055), (.074, -.062, .021, .0035)], 5), 0.004)
    c.add(tube([(.074, -.0655, -.018, .0035), (.0875, -.0705, 0, .0070), (.074, -.0655, .018, .0035)], 5), 0.004)
    c.cut(tube([(.073, -.0640, -.023, .0011), (.0950, -.0640, 0, .0011), (.073, -.0640, .023, .0011)], 5), 0.002)

    # Moustache: full, sweeping out and up. Beard: along the jaw to a point. Both made of strands.
    def hair(z):
        for i in range(6):
            o = i * .0026
            c.add(tube([(.0985 - o * .4, -.0430 - o, z * .002, .0040), (.0935 - o * .3, -.0485 - o, z * .016, .0050), (.0790, -.0545 - o * .8, z * .032, .0042), (.0665, -.0490 - o * .3, z * .0465, .0028), (.0610, -.0390, z * .0540, .0009)], 5), 0.0025)
        for row in range(3):
            for i in range(13):
                t = (i + row * .33) / 13
                x, y, w = .074 - t * .088, -.090 + t * .080 - row * .015, .026 + t * .046
                L = .048 * (1 - t) ** 1.2 + .030
                c.add(tube([(x, y, z * w * .90, .0070), (x + .012 * (1 - t) + .003, y - L * .5, z * (w * .88 + .002), .0078), (x + .020 * (1 - t), y - L, z * w * .50, .0015)], 4), 0.0032)
        for i in range(5):
            c.add(tube([(.004 - i * .007, -.014 + i * .003, z * .0715, .0062), (.004 - i * .0075, -.052, z * .0665, .0055), (.014 - i * .007, -.084, z * .0570, .0010)], 4), 0.0035)
        c.add(egg((-.024, .002, z * .079), (.016, .028, .007), (.15, 0, 0)), 0.006)                     # ear
        c.cut(egg((-.019, .004, z * .086), (.008, .017, .004), (.15, 0, 0)), 0.004)
        c.add(egg((-.020, -.036, z * .083), (.0075, .0100, .0075)), 0.002)
        c.add(egg((-.020, -.052, z * .083), (.0055, .0085, .0055)), 0.002)                              # pearl earring
    both(hair)
    for i in range(13):
        z = (i - 6) * .0045
        c.add(tube([(.084 - abs(z) * .3, -.096, z, .0070), (.094 - abs(z) * .4, -.128, z * .9, .0080), (.096 - abs(z) * .5, -.176 + abs(z) * 1.1, z * .30, .0012)], 4), 0.0035)
    c.add(egg((.0880, -.0845, 0), (.0040, .0075, .0055)), 0.004)
    bare = c.d.copy()

    # Jiretop: folded band round the brow, tall soft crown leaning back, jewel, plume and pearl tassel.
    c.add(tube([(-.018, .085, 0, .091), (-.034, .128, 0, .083), (-.062, .163, 0, .063), (-.094, .184, 0, .040), (-.122, .190, 0, .021), (-.138, .182, 0, .010)], 7), 0.018)
    t = .20
    for k, (dy, r, g) in enumerate(((.052, .0180, 0), (.076, .0190, -.002), (.101, .0185, .003))):
        def ring(X, Y, Z, dy=dy, r=r, g=g):
            v = (Y - dy) - (X + .012) * t
            u = X + .012 + (Y - dy) * t
            a = np.arctan2(Z, u)
            q = np.sqrt((u / 1.13) ** 2 + Z ** 2)
            e = np.hypot(q - (.0895 - g), v * .92) - r
            return (e + .0016 * np.sin(a * 26 + v * 150 + k * 1.7)).astype(F)
        c.add((ring, (-.15, dy - .06, -.125), (.13, dy + .06, .125)), 0.004)
    c.carve(lambda X, Y, Z: .0016 * np.sin((Y * .75 - X * .75 + np.abs(Z) * .25) * 165) * ease(Y - X * .2, .118, .135), (-.15, .10, -.11), (.09, .28, .11))
    # Jewel and feather plume on the brow.
    c.add(egg((.1125, .100, 0), (.010, .022, .017)), 0.003)
    both(lambda z: c.add(egg((.1060, .092, z * .025), (.0085, .011, .010)), 0.003))
    for i in range(7):
        w = (i - 3) * .0062
        c.add(tube([(.112, .120, w * .3, .0034), (.118, .165, w, .0046), (.108, .212 - abs(w) * 1.3, w * 1.9, .0046), (.088, .240 - abs(w) * 2, w * 2.4, .0012)], 5), 0.0025)
    # Pearl strings looped along the band, and a tassel at the right ear.
    for i in range(44):
        a = i / 44 * 6.283
        u, zz = np.cos(a) * .1175, np.sin(a) * .1045
        y = .086 + u * t + .006 * np.cos(a * 8)
        c.add(egg((u * 1.02 - .012, y, zz), (.0042, .0042, .0042)), 0.001)
    for j in range(3):
        for i in range(9):
            c.add(egg((-.030 + j * .009 - i * .0007, .064 - i * .0098, .1045 + .002 * np.sin(j * 2.1) - i * .0012), (.0046, .0052, .0046)), 0.001)
        c.add(egg((-.036 + j * .009, -.033, .0935), (.0055, .0120, .0055)), 0.002)
    # Collar beads hide the join with the neck.
    return c, HEAD


# ------------------------------------------------------------------ surface

def surface(c, shift=(0, 0, 0)):
    """Naive surface nets, with normals and hollows taken from the field."""
    d = c.d
    neg = d < 0
    n = np.array(d.shape)
    cell = np.zeros(n - 1, np.int8)
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    at = lambda a, i, j, k: a[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k]
    for o in corners:
        cell += at(neg, *o)
    idx = np.argwhere((cell > 0) & (cell < 8))
    num = np.full(n - 1, -1, np.int32)
    num[tuple(idx.T)] = np.arange(len(idx))
    acc, cnt = np.zeros((len(idx), 3)), np.zeros(len(idx))
    val = {o: d[tuple((idx + o).T)] for o in corners}
    for a in corners:
        for ax in range(3):
            if a[ax]:
                continue
            b = list(a); b[ax] = 1; b = tuple(b)
            va, vb = val[a], val[b]
            m = (va < 0) != (vb < 0)
            t = va[m] / (va[m] - vb[m])
            p = np.tile(np.array(a, float), (m.sum(), 1)); p[:, ax] += t
            acc[m] += p; cnt[m] += 1
    pos = idx + acc / cnt[:, None]
    faces = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        s0 = [slice(None)] * 3; s1 = [slice(None)] * 3
        s0[ax] = slice(0, -1); s1[ax] = slice(1, None)
        e = np.argwhere(neg[tuple(s0)] != neg[tuple(s1)])
        ok = (e[:, u] > 0) & (e[:, v] > 0) & (e[:, u] < n[u] - 1) & (e[:, v] < n[v] - 1)
        e = e[ok]
        inside = neg[tuple(e.T)]
        def q(du, dv):
            f = e.copy(); f[:, u] -= du; f[:, v] -= dv
            return num[tuple(f.T)]
        a, b, cc, dd = q(1, 1), q(0, 1), q(0, 0), q(1, 0)
        quad = np.stack([a, b, cc, dd], 1)
        quad[~inside] = quad[~inside][:, ::-1]
        faces += [quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]
    faces = np.vstack(faces)

    def sample(off):
        p = np.clip(pos + off, 0, n - 1.001)
        i = p.astype(int); f = p - i
        r = 0
        for o in corners:
            w = np.prod([f[:, k] if o[k] else 1 - f[:, k] for k in range(3)], 0)
            r = r + w * d[tuple((i + o).T)]
        return r
    nor = np.stack([sample(np.eye(3)[k] * .8) - sample(-np.eye(3)[k] * .8) for k in range(3)], 1)
    nor /= np.linalg.norm(nor, axis=1, keepdims=True) + 1e-9
    # Hollows: how closed-in the surface is a few centimetres out (1 = open).
    ao = np.ones(len(pos))
    for s in (.012, .03, .07):
        ao *= np.clip(.35 + .65 * sample(nor * s / c.h) / s, 0.15, 1)
    world = pos * c.h + c.lo + np.array(shift)
    return world.astype(F), nor.astype(F), ao.astype(F), faces.astype(np.uint32)


def main():
    parts = {'horse': horse(), 'rider': rider(), 'sword': sword(), 'reins': reins()}
    h, at = head()
    for name, c in list(parts.items()) + [('head', h)]:
        p, n, a, f = surface(c, at if name == 'head' else (0, 0, 0))
        # Drop crumbs: keep pieces with a fair number of vertices.
        with open(f'{OUT}/{name}.bin', 'wb') as o:
            np.array([len(p), len(f)], np.uint32).tofile(o); p.tofile(o); n.tofile(o); a.tofile(o); f.tofile(o)
        print(name, c.d.shape, len(p), 'vertices', len(f), 'triangles', flush=True)


if __name__ == "__main__":
    main()
