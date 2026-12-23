"""Sculpts the seated Ganpati for the Mumbai pandal (original work, no scanned or imported mesh; uses the clay tools of tools/statue).

x = the viewer's right, y = up, z = towards the viewer. The figure is 6 units tall, feet at y = 0.
Usage: python tools/raja/sculpt.py <outDir> [coarse]     then: node tools/raja/pack.mjs <outDir>
"""
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statue'))
from sculpt import Clay, ease, egg, spline, surface, tube, OUT  # noqa: E402

rgb = lambda h: np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255])
mix = lambda a, b, t: a + (b - a) * np.asarray(t)[..., None]
SKIN, WARM, PINK, NAIL = rgb(0xefb48e), rgb(0xe08e64), rgb(0xd9785e), rgb(0xb9483f)
EAR = rgb(0xdd8468)


def hand_up(c, x, y, z, s):
    """Open palm facing the viewer, fingers up; s = +1 puts the thumb on the viewer's right."""
    c.add(egg((x, y, z), (.185, .22, .085)), .05)
    for i, (dx, l) in enumerate([(-.135, .27), (-.045, .34), (.045, .36), (.135, .31)]):
        X = x + dx * s
        c.add(tube([(X, y + .14, z, .058), (X + dx * s * .12, y + .14 + l * .55, z + .015, .053), (X + dx * s * .2, y + .16 + l, z + .05, .04)], 4), .025)
    c.add(tube([(x + .13 * s, y - .06, z + .02, .07), (x + .27 * s, y + .07, z + .07, .055), (x + .31 * s, y + .22, z + .09, .042)], 4), .035)


def fist(c, x, y, z, s, finger):
    """Hand held up round an object; `finger` raises the forefinger."""
    c.add(egg((x, y, z), (.17, .19, .15)), .05)
    for i in range(4):
        if i == 0 and finger:
            c.add(tube([(x, y + .1, z + .05, .062), (x, y + .27, z + .05, .052), (x, y + .44, z + .03, .036)], 4), .025)
            continue
        Y = y + .12 - i * .085
        c.add(tube([(x - .15 * s, Y, z + .04, .052), (x - .03 * s, Y - .01, z + .165, .055), (x + .12 * s, Y - .01, z + .13, .045)], 4), .018)
    c.add(tube([(x + .13 * s, y - .06, z + .03, .066), (x + .12 * s, y + .08, z + .16, .052), (x + .02 * s, y + .13, z + .2, .04)], 4), .025)


def body():
    c = Clay((-2.35, -.05, -1.0), (2.35, 5.2, 2.5), .025)
    c.add(egg((0, 3.02, .16), (1.0, .92, .86)))
    c.add(egg((0, 3.85, .02), (1.02, .62, .58)), .3)
    for s in (-1, 1):
        c.add(egg((s * .42, 3.86, .4), (.44, .33, .25)), .15)
        c.add(egg((s * .98, 4.08, -.02), (.37, .35, .36)), .15)
        c.add(egg((s * .95, 2.75, .12), (.3, .4, .5)), .25)
    c.add(tube([(0, 4.1, 0, .5), (0, 4.6, .05, .42)], 3), .2)
    c.cut(egg((0, 2.98, 1.03), (.055, .075, .07)), .05)
    # Front arms: one hand raised in blessing, the other resting on the knee.
    c.add(tube([(-1.02, 4.05, 0, .35), (-1.32, 3.62, .12, .325), (-1.5, 3.2, .35, .27), (-1.42, 3.0, .75, .225), (-1.27, 3.0, 1.12, .15)], 7), .08)
    hand_up(c, -1.24, 3.2, 1.2, 1)
    c.add(tube([(1.02, 4.05, 0, .35), (1.36, 3.62, .12, .325), (1.5, 3.14, .38, .27), (1.32, 2.82, .9, .22), (1.1, 2.76, 1.24, .15)], 7), .08)
    c.add(egg((1.03, 2.72, 1.42), (.19, .1, .22)), .05)
    for i, dx in enumerate((-.135, -.045, .045, .135)):
        c.add(tube([(1.02 + dx, 2.72, 1.54, .058), (1.0 + dx * 1.1, 2.69, 1.76, .052), (.99 + dx * 1.15, 2.55, 1.93, .04)], 4), .025)
    c.add(tube([(.88, 2.72, 1.36, .066), (.76, 2.7, 1.52, .053), (.72, 2.66, 1.66, .04)], 4), .03)
    # Rear arms, raised with the chakra and the shankh.
    for s in (-1, 1):
        c.add(tube([(s * .95, 4.12, -.24, .33), (s * 1.5, 3.8, -.36, .3), (s * 1.86, 3.76, -.24, .25), (s * 2.02, 4.12, -.06, .2), (s * 2.03, 4.45, .06, .14)], 7), .08)
        fist(c, s * 2.03, 4.6, .1, -s, s < 0)
    for s in (-1, 1):
        c.add(tube([(s * .95, .75, 1.4, .24), (s * .95, .25, 1.45, .2)], 3), .05)
        c.add(egg((s * .97, .17, 1.72), (.25, .16, .42)), .06)
        for i in range(5):
            c.add(egg((s * (.8 + i * .092), .11, 2.13 - i * .045), (.066 if i == 0 else .05, .068, .15)), .012)

    def paint(p, n):
        x, y, z = p.T
        col = np.tile(SKIN, (len(p), 1))
        col = mix(col, WARM, .5 * np.exp(-((np.abs(x) - 1.24) ** 2 + (y - 3.2) ** 2 + (z - 1.3) ** 2) / .08) * (x < 0))
        for cx, cy, cz in [(-2.03, 4.6, .1), (2.03, 4.6, .1), (1.03, 2.7, 1.6)]:
            col = mix(col, WARM, .5 * np.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / .08))
        for i in range(5):
            col = mix(col, NAIL, .75 * (((np.abs(x) - .8 - i * .092) / .038) ** 2 + ((z - 2.21 + i * .045) / .05) ** 2 < 1) * (y > .1) * (y < .3))
        return col
    return c, paint


def head_clay():
    c = Clay((-1.46, 3.45, -.55), (1.46, 5.75, 1.4), .0145)
    c.add(egg((0, 4.95, .14), (.53, .6, .5)))
    for s in (-1, 1):
        c.add(egg((s * .2, 5.12, .4), (.27, .28, .24)), .14)
        c.add(egg((s * .29, 4.66, .44), (.32, .31, .27)), .12)
        c.add(egg((s * .25, 4.98, .5), (.17, .06, .14)), .05)
    c.add(egg((0, 4.3, .4), (.3, .2, .28)), .12)
    # Trunk, turned to his left and curled up at the tip.
    c.add(tube([(0, 4.95, .47, .27), (0, 4.6, .68, .235), (0, 4.25, .84, .2), (.03, 3.95, .96, .175), (.2, 3.74, 1.05, .155), (.45, 3.73, 1.08, .135), (.58, 3.9, 1.06, .115), (.49, 4.03, 1.05, .1)], 8), .1)
    c.cut(egg((.455, 4.08, 1.07), (.045, .035, .05)), .02)
    c.add(egg((0, 4.2, .62), (.19, .075, .13)), .03)

    def front(x, y):
        i, j = int(round((x - c.lo[0]) / c.h)), int(round((y - c.lo[1]) / c.h))
        return c.lo[2] + c.h * np.nonzero(c.d[i, j] < 0)[0].max()
    for s in (-1, 1):
        for a, r0 in (((-.125, .02), (-.05, -.066), (.06, -.078), (.16, -.026)), .021), (((-.115, .03), (-.05, .068), (.06, .066), (.14, 0)), .013):
            t = np.linspace(0, 1, 9)[:, None]; a = np.array(a)
            q = (1 - t) ** 3 * a[0] + 3 * t * (1 - t) ** 2 * a[1] + 3 * t * t * (1 - t) * a[2] + t ** 3 * a[3]
            pts = [(s * (.285 + u), 4.9 - v, front(s * (.285 + u), 4.9 - v), r0 * (.45 + .55 * np.sin(np.pi * (k + .6) / 9.2))) for k, (u, v) in enumerate(q)]
            c.add(tube(pts, 3), .012)

    def rings(x, y, z):
        w = ease(z, .55, .75) * ease(np.abs(x) * -1, -.75, -.6) * (1 - ease(y, 4.6, 4.95))
        t = np.where(y > 3.98, y * 1.0, 3.98 - (x - .03) * 1.0)
        w = w * np.where(y > 4.1, ease(-np.abs(x), -.30, -.17), 1)
        return (.0035 * np.cos(t * 62) * w).astype(np.float32)
    c.carve(rings, (-.3, 3.5, .5), (.75, 5.0, 1.35))
    # Ears: broad fans with a rolled rim and soft folds.
    for s in (-1, 1):
        c.add(egg((s * .86, 4.93, .1), (.47, .54, .075), (0, -s * .25, 0)), .05)
        c.add(egg((s * .78, 4.56, .13), (.28, .34, .065), (0, -s * .25, 0)), .08)
        c.cut(egg((s * .87, 4.92, .235), (.31, .38, .075), (0, -s * .25, 0)), .05)

        def folds(x, y, z, s=s):
            u, v = np.abs(x) - .5, y - 4.95
            return (.010 * np.abs(np.cos(np.arctan2(v, u + .05) * 6.5 + .5 * np.sin(v * 9))) ** 3 * ease(np.abs(x), .6, .72)).astype(np.float32)
        lo, hi = (.55, 1.4) if s > 0 else (-1.4, -.55)
        c.carve(folds, (lo, 4.3, -.05), (hi, 5.45, .4))

    def paint(p, n):
        x, y, z = p.T
        col = np.tile(SKIN, (len(p), 1))
        col = mix(col, WARM, .35 * ease(z, .5, 1.0) * (1 - ease(y, 4.1, 4.7)))
        ear = ease(np.abs(x), .54, .66) * (y > 4.15) * (z < .5)
        col = mix(col, EAR, ear)
        tip = np.exp(-((x - .5) ** 2 + (y - 4.05) ** 2) / .02)
        col = mix(col, PINK, .75 * np.clip(tip, 0, 1))
        # Airbrushed blush: deeper towards the heart of the ears, the cheeks and under the brows.
        deep = np.exp(-(((np.abs(x) - .82) / .3) ** 2 + ((y - 4.9) / .4) ** 2)) * ease(np.abs(x), .54, .66)
        col = mix(col, rgb(0xc25f50), .55 * deep)
        col = mix(col, rgb(0xe58d70), .45 * np.exp(-(((np.abs(x) - .36) / .15) ** 2 + ((y - 4.62) / .13) ** 2)) * (z > .4))
        col = mix(col, rgb(0xcf7d5c), .35 * np.exp(-(((np.abs(x) - .27) / .17) ** 2 + ((y - 5.03) / .035) ** 2)) * (z > .4))
        return col
    return c, paint


def dhoti():
    c = Clay((-1.75, .1, -.75), (1.75, 2.75, 2.2), .0175)
    c.add(egg((0, 2.05, .2), (1.08, .52, .82)))
    for s in (-1, 1):
        c.add(tube([(s * .5, 2.02, .1, .6), (s * .78, 2.03, .85, .57), (s * .95, 2.0, 1.32, .54)], 5), .15)
        c.add(tube([(s * .95, 1.98, 1.32, .54), (s * .99, 1.3, 1.36, .5), (s * .98, .5, 1.38, .5)], 5), .1)
    c.add(egg((0, 1.25, .95), (.75, 1.05, .42)), .2)
    c.add(tube([(0, 2.4, 1.0, .2), (0, 1.7, 1.42, .2), (0, 1.0, 1.55, .21), (0, .4, 1.6, .24)], 5, .6), .05)

    def folds(x, y, z):
        a = np.arctan2(np.abs(x) - .02, 3.1 - y)
        w = ease(np.abs(x), .16, .32) * ease(z, -.1, .5)
        a = a + .018 * np.sin(y * 5 + x * 3) + .01 * np.sin(y * 11 - x * 7)
        crease = lambda v: 1 - 2 * np.abs(np.sin(v)) ** .55
        return ((.030 * crease(a * 21) + .012 * crease(a * 53 + 1)) * w + .012 * np.cos(x * 95) * (1 - ease(np.abs(x), .16, .22)) * ease(z, .8, 1.1)).astype(np.float32)
    c.carve(folds, (-1.75, .1, -.75), (1.75, 2.75, 2.2))
    c.cut(egg((0, -.45, 1.2), (3, .62, 3)), .02)

    def paint(p, n):
        x, y, z = p.T
        green, deep, red, gold = rgb(0x6f9a2a), rgb(0x3d6618), rgb(0xa3162a), rgb(0xe2b13c)
        a = np.arctan2(np.abs(x) - .02, 3.1 - y) + .018 * np.sin(y * 5 + x * 3) + .01 * np.sin(y * 11 - x * 7)
        col = mix(np.tile(green, (len(p), 1)), deep, .8 * (1 - np.abs(np.sin(a * 21)) ** .6))
        band = ((np.abs(x) < .2) & (z > .9)) | (y < .62)
        edge = ((np.abs(np.abs(x) - .19) < .03) & (z > .9)) | (np.abs(y - .61) < .035)
        t = np.where(y < .62, np.abs(x) * 1.0, y)
        dot = np.where(y < .62, np.abs(y - .4), np.abs(x)) + np.abs((t * 4) % 1 - .5) * .25 < .1
        col[band] = red
        col[band & dot] = gold
        col[edge] = gold
        return col
    return c, paint


def shawl():
    c = Clay((-1.95, .15, -.6), (1.95, 4.75, 1.6), .018)
    path = lambda s: [(s * .3, 4.5, -.35, .2), (s * .62, 4.47, -.02, .22), (s * .72, 4.2, .47, .22), (s * .72, 3.75, .72, .22), (s * .82, 3.2, .93, .22), (s * 1.12, 2.65, .84, .22), (s * 1.62, 2.1, .66, .22), (s * 1.68, 1.2, .74, .23), (s * 1.66, .42, .8, .25)]
    for s in (-1, 1):
        c.add(tube(path(s), 7, .36))

    def across(p):
        """Distance across the band (0 = middle) and along it."""
        best, along = np.full(len(p), 9.), np.zeros(len(p))
        q = spline(np.array(path(1)), 12)[:, :3]
        P = np.c_[np.abs(p[:, 0]), p[:, 1:]]
        for i in range(len(q)):
            d = np.linalg.norm(P - q[i], axis=1)
            m = d < best
            best[m] = d[m]; along[m] = i
        return best, along

    def folds(x, y, z):
        return (.012 * np.cos((np.abs(x) + .25 * y) * 48)).astype(np.float32)
    c.carve(folds, (-1.95, .15, -.6), (1.95, 4.75, 1.6))

    def paint(p, n):
        d, a = across(p)
        red, gold, dark = rgb(0xa01428), rgb(0xe6b84a), rgb(0x5e0c1c)
        col = np.tile(red, (len(p), 1))
        col[d > .165] = gold
        u = np.abs((a / 11) % 1 - .5) + np.abs(d) * 3.2
        col[(u < .28)] = gold
        col[(u < .13)] = dark
        col[p[:, 1] < .45] = gold
        return col
    return c, paint


def ivory():
    """Tusks (his left one broken short, as Ekadanta) and the spiral shankh."""
    c = Clay((-.6, 4.0, -.2), (2.45, 5.65, 1.25), .0135)
    c.add(tube([(-.19, 4.5, .5, .085), (-.27, 4.36, .7, .078), (-.35, 4.24, .87, .06), (-.4, 4.2, 1.0, .03)], 6), 0)
    c.add(tube([(.19, 4.5, .5, .085), (.27, 4.36, .7, .078), (.32, 4.29, .79, .07)], 6), 0)
    a, u = np.array((2.03, 5.02, .2)), np.array((.26, .95, .1)); u /= np.linalg.norm(u)
    prof = np.array([(-.5, .035), (-.38, .06), (-.22, .12), (-.05, .19), (.08, .225), (.18, .2), (.27, .14), (.36, .085), (.46, .02)])
    c.add(tube([(*(a + u * h), w) for h, w in prof], 5), 0)
    v = np.cross(u, (0, 0, 1)); v /= np.linalg.norm(v); w = np.cross(u, v)
    spiral = [(*(a + u * h + (v * np.cos(q) + w * np.sin(q)) * np.interp(h, prof[:, 0], prof[:, 1])), .034 * np.interp(h, prof[:, 0], prof[:, 1]) / .2 + .008) for h, q in zip(np.linspace(-.05, .43, 44), np.linspace(0, 6.5 * np.pi, 44))]
    c.add(tube(spiral, 2), .02)
    c.add(tube([(*(a + u * h + np.array((-.02, 0, .13 + d))), q) for h, d, q in ((-.36, -.07, .03), (-.15, .02, .06), (.03, .05, .07))], 6), .03)
    c.cut(egg(a - u * .1 + np.array((-.02, 0, .24)), (.045, .19, .06), (-.27, 0, 0)), .02)

    def paint(p, n):
        col = np.tile(rgb(0xfff3de), (len(p), 1))
        d = np.linalg.norm((p - (a - u * .1 + np.array((-.02, 0, .2)))) / (.09, .2, .07), axis=1)
        return mix(col, rgb(0xf0a78c), np.clip(1.3 - d, 0, 1))
    return c, paint


def flowers():
    """Marigold garland, resting on the shawl and the belly."""
    under = [body()[0], shawl()[0], dhoti()[0]]
    c = Clay((-1.0, 2.5, .1), (1.0, 4.75, 1.75), .015)
    q = spline(np.array([(-.56, 4.45), (-.64, 4.0), (-.62, 3.4), (-.42, 2.98), (0, 2.76), (.42, 2.98), (.62, 3.4), (.64, 4.0), (.56, 4.45)]), 12)

    def front(x, y):
        best = 0
        for k in under:
            i, j = int(round((x - k.lo[0]) / k.h)), int(round((y - k.lo[1]) / k.h))
            if 0 <= i < k.n[0] and 0 <= j < k.n[1]:
                z = np.nonzero(k.d[i, j] < 0)[0]
                best = max(best, k.lo[2] + k.h * z.max()) if len(z) else best
        return best
    z = np.array([front(*p) for p in q])
    z = np.maximum(z, np.convolve(np.pad(z, 4, 'edge'), np.ones(9) / 9, 'valid')) + .045
    q = np.c_[q, z]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    beads = np.array([[np.interp(s, L, q[:, k]) for k in range(3)] for s in np.arange(0, L[-1], .105)])
    for b in beads:
        c.add(egg(b, (.082, .075, .075)), .006)
    c.carve(lambda x, y, z: (.006 * np.cos(x * 130) * np.cos(y * 130) * np.cos(z * 130)).astype(np.float32), (-1, 2.5, .1), (1, 4.75, 1.75))
    tones = [rgb(0xf0a01c), rgb(0xe8760f), rgb(0xf0a01c), rgb(0xe8760f), rgb(0x9c1224), rgb(0xf3e6cf)]

    def paint(p, n):
        i = np.argmin(((p[:, None] - beads[None]) ** 2).sum(2), 1)
        i = np.minimum(i, len(beads) - 1 - i)
        return np.array(tones)[i % 6]
    return c, paint


def gold():
    """Necklaces, pendant, belt, armlets and bracelets, laid on the surface of the body."""
    skin, cloth = body()[0], dhoti()[0]
    c = Clay((-2.4, 2.2, -.9), (2.4, 4.75, 1.75), .018)

    def field(k, q):
        i = np.round((np.array(q) - k.lo) / k.h).astype(int)
        return k.d[tuple(i)] if np.all(i >= 0) and np.all(i < k.n) else 9.

    def out(o, u, far=1.9):
        """Last point on the body along the ray from o in direction u."""
        o, u, hit = np.array(o, float), np.array(u, float) / np.linalg.norm(u), 0
        for r in np.arange(0, far, .012):
            if min(field(skin, o + u * r), field(cloth, o + u * r)) < 0:
                hit = r
        return o + u * hit

    def chain(pts, r, bead):
        q = spline(np.array(pts), 9)
        q = np.array([out((x, y, 0), (0, 0, 1)) for x, y in q])
        q[:, 2] = np.convolve(np.pad(q[:, 2], 2, 'edge'), np.ones(5) / 5, 'valid') + r * .5
        c.add(tube(np.c_[q, np.full(len(q), r * .6)], 2), .01)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        for s in np.arange(0, L[-1], bead):
            c.add(egg([np.interp(s, L, q[:, k]) for k in range(3)], (r, r, r)), .008)

    chain([(-.52, 4.25), (-.36, 3.82), (0, 3.6), (.36, 3.82), (.52, 4.25)], .05, .1)
    chain([(-.6, 4.25), (-.46, 3.5), (-.2, 3.12), (0, 3.04), (.2, 3.12), (.46, 3.5), (.6, 4.25)], .06, .12)
    for y, R in ((3.58, .17), (2.98, .23)):
        p = out((0, y, 0), (0, 0, 1))
        c.add(egg(p + [0, 0, .03], (R, R, .06)), .02)
        for i in range(12):
            a = i * np.pi / 6
            c.add(egg(p + [np.cos(a) * R, np.sin(a) * R, .035], (R * .24, R * .24, .055)), .012)
        c.add(egg(p + [0, 0, .08], (R * .42, R * .42, .06)), .008)
        c.add(egg(p + [0, -R * 1.45, .02], (R * .22, R * .4, .05)), .02)
    # Belt: a broad band with studs.
    ring = np.array([out((0, 2.5, .15), (np.cos(a), 0, np.sin(a)), 1.7) for a in np.linspace(-.5, np.pi + .5, 46)])
    for dy, r in ((-.085, .035), (.085, .035), (0, .07)):
        c.add(tube(np.c_[ring[:, 0], ring[:, 1] + dy, ring[:, 2], np.full(len(ring), r)], 2), .03)
    for q in ring[::2]:
        c.add(egg(q + (q - [0, 2.5, .15]) * .05, (.07, .07, .05)), .008)
    p = out((0, 2.5, 0), (0, 0, 1)); c.add(egg(p + [0, 0, .04], (.2, .17, .08)), .015)

    def band(o, axis, r, w=.05):
        o, u = np.array(o, float), np.array(axis, float); u /= np.linalg.norm(u)
        a = np.cross(u, [0.3, .2, 1]); a /= np.linalg.norm(a); b = np.cross(u, a)
        t = np.linspace(0, 2 * np.pi, 25)
        pts = o + r * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b)
        for d in (-w, w):
            c.add(tube(np.c_[pts + u * d, np.full(25, w * .75)], 2), .03)
        for q in pts[::2]:
            c.add(egg(q, (w * 1.1,) * 3), .01)
    for s in (-1, 1):
        band((s * 1.19, 3.83, .06), (s * .3, -.43, .12), .35, .07)
        band((s * 2.03, 4.33, .02), (0, 1, .35), .165)
        band((s * 1.62, 3.79, -.33), (s, -.1, .1), .3, .06)
    band((-1.31, 3.0, 1.0), (.4, 0, 1), .185)
    band((1.18, 2.78, 1.12), (-.5, -.1, 1), .185)

    def paint(p, n):
        col = np.tile(rgb(0xf0bd4c), (len(p), 1))
        for y, R in ((3.58, .17), (2.98, .23)):
            col[np.hypot(p[:, 0], p[:, 1] - y) < R * .36] = rgb(0xc01a3a)
        return col
    return c, paint


def make(name):
    c, paint = {'body': body, 'head': head_clay, 'dhoti': dhoti, 'shawl': shawl, 'gold': gold, 'ivory': ivory, 'flowers': flowers}[name]()
    p, n, a, f = surface(c)
    col = np.clip(paint(p, n), 0, 1) * ((.42, .33, .28) + np.array((.58, .67, .72)) * np.clip(a / .8, 0, 1)[:, None])
    with open(f'{OUT}/{name}.bin', 'wb') as o:
        np.array([len(p), len(f)], np.uint32).tofile(o)
        p.tofile(o); n.tofile(o); col.astype(np.float32).tofile(o); f.tofile(o)
    if name == 'head':
        # Front of the face as a height map, for the painted eyes and tilak: 49 x 49 over x -0.48..0.48, y 4.55..5.51.
        xs, ys = np.linspace(-.48, .48, 49), np.linspace(4.55, 5.51, 49)
        d, h = c.d, c.h
        out = np.zeros((49, 49), np.float32)
        for j, y in enumerate(ys):
            for i, x in enumerate(xs):
                col = d[int(round((x - c.lo[0]) / h)), int(round((y - c.lo[1]) / h))]
                inside = np.nonzero(col < 0)[0]
                if not len(inside):
                    continue
                k = inside.max()
                out[j, i] = c.lo[2] + h * (k + col[k] / (col[k] - col[k + 1]))
        out.tofile(f'{OUT}/face.f32')
    return f'{name} {c.d.shape} {len(p)} vertices {len(f)} triangles'


if __name__ == '__main__':
    with Pool(4) as pool:
        for r in pool.imap_unordered(make, ['gold', 'flowers', 'head', 'ivory', 'body', 'shawl', 'dhoti']):
            print(r, flush=True)
