"""Draws the exercises added to the catalog as SVG pictograms: one neutral figure, two positions.

Run: python3 draw.py <output folder>. It prints, per picture, how much of what matters falls under
the corner the guided workout's button covers, and stops if a supporting foot (or the glutes on a
bench, or the forearms of a plank) does not touch what it stands on, or a limb goes into a prop.
"""

import math
import sys
from pathlib import Path

W, H = 680, 510
FLOOR = 470
S = 0.97
TORSO, HEAD, THIGH, SHIN, UPPER, FORE = (n * S for n in (118, 50, 92, 90, 66, 62))
LEG = THIGH + SHIN
R_HEAD = 25 * S
TORSO_W, LIMB_W, FOOT_W = 40 * S, 25 * S, 21 * S
HEEL, TOE = (-8 * S, 13 * S), (38 * S, 13 * S)  # the foot, from the ankle, flat
GAP = 7  # the background-coloured edge that sets a near limb apart from what is behind it

BACK = '#2F3542'  # dark, as the catalog's photographs mostly are, in light and in dark mode
NEAR, FAR = '#EDEBE6', '#9EA6B2'
PROP, PROP_EDGE, FLOOR_C = '#505B6F', '#7C879B', '#7C879B'

# The guided workout's "Cómo se hace" button used to cover this corner of a picture (in its 680×510
# coordinates, the largest of the screens measured); it no longer does. The drawings still keep
# what matters out of it if they can, so that they do not change.
CORNER = (353, 343)
MAX_ZOOM, MIN_ZOOM, FALLBACK_ZOOM, MARGIN = 1.22, 0.95, 1.05, 28


def rad(a):
    return math.radians(a)


def down(a, n):
    """A vector of length n at `a` degrees from straight down, positive towards the face."""
    return (math.sin(rad(a)) * n, math.cos(rad(a)) * n)


def add(p, q, k=1.0):
    return (p[0] + k * q[0], p[1] + k * q[1])


def rot(p, a):
    r = rad(a)
    return (p[0] * math.cos(r) - p[1] * math.sin(r), p[0] * math.sin(r) + p[1] * math.cos(r))


def foot(ankle, pitch):
    return add(ankle, rot(HEEL, pitch)), add(ankle, rot(TOE, pitch))


def ankle_on(x, ground, pitch):
    """The ankle of a foot at `pitch` whose lowest point is on `ground`, its ankle at `x`."""
    low = max(rot(HEEL, pitch)[1], rot(TOE, pitch)[1])
    return (x, ground - FOOT_W / 2 - low)


def knee(hip, ankle, bend, a=THIGH, b=SHIN):
    """Two-segment inverse kinematics: the joint between, on the side `bend` (+1: forward)."""
    dx, dy = ankle[0] - hip[0], ankle[1] - hip[1]
    d = math.hypot(dx, dy)
    if d > a + b - 0.01:
        raise ValueError(f'out of reach: {d:.1f} > {a + b:.1f}')
    along = (a * a - b * b + d * d) / (2 * d)
    h = math.sqrt(max(a * a - along * along, 0))
    mx, my = hip[0] + dx * along / d, hip[1] + dy * along / d
    # perpendicular, pointing to the face's side when bend is +1
    px, py = -dy / d, dx / d
    if px * bend < 0:
        px, py = -px, -py
    return (mx + px * h, my + py * h)


def hip_over(ankle, x, reach=0.995):
    """The hip at `x` as high as a leg nearly straight to `ankle` lets it be."""
    dx = x - ankle[0]
    return (x, ankle[1] - math.sqrt((reach * LEG) ** 2 - dx * dx))


class Side:
    """A figure seen from its side, facing right (mirrored later if asked)."""

    def __init__(self, hip, t, legs, arms, h=0):
        self.J = {'hip': hip}
        J = self.J
        J['shoulder'] = add(hip, (math.sin(rad(t)) * TORSO, -math.cos(rad(t)) * TORSO))
        J['head'] = add(J['shoulder'], (math.sin(rad(t + h)) * HEAD, -math.cos(rad(t + h)) * HEAD))
        for k, leg in zip('nf', legs):
            if leg[0] == 'plant':  # ('plant', ankle, pitch, bend)
                _, ankle, pitch, bend = leg
                J['knee_' + k] = knee(hip, ankle, bend)
            else:  # ('swing', thigh, shin, pitch)
                _, th, sh, pitch = leg
                J['knee_' + k] = add(hip, down(th, THIGH))
                ankle = add(J['knee_' + k], down(sh, SHIN))
            J['ankle_' + k] = ankle
            J['heel_' + k], J['toe_' + k] = foot(ankle, pitch)
        for k, arm in zip('nf', arms):
            if arm[0] == 'reach':  # ('reach', hand, bend)
                _, hand, bend = arm
                J['elbow_' + k] = knee(J['shoulder'], hand, bend, UPPER, FORE)
                J['hand_' + k] = hand
            else:  # ('swing', upper, fore)
                _, u, w = arm
                J['elbow_' + k] = add(J['shoulder'], down(u, UPPER))
                J['hand_' + k] = add(J['elbow_' + k], down(w, FORE))

    def strokes(self):
        """(points, colour, width, near) in the order they are drawn: far side first."""
        J = self.J
        out = []
        for k, colour, near in (('f', FAR, False), ('n', NEAR, True)):
            leg = [J['hip'], J['knee_' + k], J['ankle_' + k]]
            arm = [J['shoulder'], J['elbow_' + k], J['hand_' + k]]
            ft = [J['heel_' + k], J['toe_' + k]]
            if near:
                out += [('torso', [J['hip'], J['shoulder']], NEAR, TORSO_W, False)]
                out += [('head', [J['head']], NEAR, 2 * R_HEAD, False)]
            out += [('leg', leg, colour, LIMB_W, near), ('foot', ft, colour, FOOT_W, near)]
            out += [('arm', arm, colour, LIMB_W, near)]
        return out


class Front:
    """A figure seen from the front: torso as a tapered block, legs and arms by kinematics."""

    def __init__(self, hip, feet, hands, lean=0):
        self.J = J = {'hip': hip}
        torso = TORSO * math.cos(rad(lean))
        top = (hip[0], hip[1] - torso)
        J['top'] = top
        J['head'] = (hip[0], top[1] - HEAD + 4 * S)
        self.torso = torso
        for k, side, ankle in (('r', 1, feet[0]), ('l', -1, feet[1])):
            h = (hip[0] + side * 15 * S, hip[1])
            J['hip_' + k] = h
            J['ankle_' + k] = ankle
            J['knee_' + k] = knee(h, ankle, side)  # knees outwards
            J['foot_' + k] = (ankle, (ankle[0] + side * 14 * S, ankle[1] + 12 * S))
        for k, side, hand in (('r', 1, hands[0]), ('l', -1, hands[1])):
            s = (hip[0] + side * 26 * S, top[1] + 9 * S)
            J['sh_' + k] = s
            J['hand_' + k] = hand
            J['elbow_' + k] = knee(s, hand, side, UPPER, FORE)  # elbows outwards

    def body(self):
        x, y = self.J['hip']
        t = self.J['top'][1]
        w_top, w_hip = 30 * S, 21 * S
        return [(x - w_top, t), (x + w_top, t), (x + w_hip, y), (x - w_hip, y)]

    def strokes(self):
        J = self.J
        out = []
        for k in 'rl':
            out += [('leg', [J['hip_' + k], J['knee_' + k], J['ankle_' + k]], NEAR, LIMB_W, False)]
            out += [('foot', list(J['foot_' + k]), NEAR, FOOT_W, False)]
        out += [('block', self.body(), NEAR, 12 * S, False)]
        out += [('head', [J['head']], NEAR, 2 * R_HEAD, False)]
        for k in 'rl':
            out += [('arm', [J['sh_' + k], J['elbow_' + k], J['hand_' + k]], NEAR, LIMB_W, True)]
        return out

    def feet_bottom(self, k):
        return self.J['ankle_' + k][1] + 12 * S + FOOT_W / 2


# Props: ('rect', x, y, w, h) or ('ball', cx, cy, r) or ('wall', face_x, side) -----------------


def bottom_of(fig, name):
    J = fig.J
    if name.startswith('foot_') and isinstance(fig, Side):
        k = name[-1]
        return max(J['heel_' + k][1], J['toe_' + k][1]) + FOOT_W / 2
    if name.startswith('foot_'):
        return fig.feet_bottom(name[-1])
    if name == 'hip':
        return J['hip'][1] + TORSO_W / 2
    if name.startswith(('elbow_', 'hand_')):
        return J[name][1] + LIMB_W / 2
    raise KeyError(name)


class Picture:
    def __init__(self, fig, supports, props=(), mirror=False):
        self.fig, self.supports, self.props, self.mirror = fig, supports, list(props), mirror


def check(name, pic):
    """Every support touches what it stands on; no limb goes into a prop."""
    for joint, ground in pic.supports:
        b = bottom_of(pic.fig, joint)
        if abs(b - ground) > 0.6:
            raise SystemExit(f'{name}: {joint} at {b:.1f}, not on {ground:.1f}')
    for prop in pic.props:
        if prop[0] != 'rect':
            continue
        _, x, y, w, h = prop
        for kind, pts, _, width, _ in pic.fig.strokes():
            if kind in ('head', 'block'):
                continue
            r = width / 2
            for a, b in zip(pts, pts[1:]):
                for i in range(21):
                    px, py = a[0] + (b[0] - a[0]) * i / 20, a[1] + (b[1] - a[1]) * i / 20
                    if x + r - 1 < px < x + w - r + 1 and py + r > y + 1.5:
                        raise SystemExit(f'{name}: {kind} goes into a prop at {px:.0f},{py:.0f}')


# Drawing -----------------------------------------------------------------------------------


def fmt(v):
    return f'{v:.1f}'


def pts(points):
    return ' '.join(f'{fmt(x)},{fmt(y)}' for x, y in points)


def poly(points, colour, width):
    return (
        f'<polyline points="{pts(points)}" fill="none" stroke="{colour}" '
        f'stroke-width="{fmt(width)}" stroke-linecap="round" stroke-linejoin="round"/>'
    )


def halo_from(points):
    """A near limb's edge starts a little way down its first segment, so that it never cuts a
    thin arc out of the torso where the limb joins it."""
    (ax, ay), (bx, by) = points[0], points[1]
    return [(ax + (bx - ax) * 0.4, ay + (by - ay) * 0.4)] + points[1:]


def draw_figure(fig):
    out = []
    for kind, points, colour, width, near in fig.strokes():
        if kind == 'head':
            (x, y), = points
            out.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="{fmt(R_HEAD)}" fill="{colour}"/>')
            continue
        if kind == 'block':
            out.append(
                f'<polygon points="{pts(points)}" fill="{colour}" stroke="{colour}" '
                f'stroke-width="{fmt(width)}" stroke-linejoin="round"/>'
            )
            continue
        if near and kind != 'foot':
            out.append(poly(halo_from(points), BACK, width + 2 * GAP))
        elif near:
            out.append(poly(points, BACK, width + 2 * GAP))
        out.append(poly(points, colour, width))
    return out


def draw_prop(prop):
    if prop[0] == 'rect':
        _, x, y, w, h = prop
        return (
            f'<rect x="{fmt(x)}" y="{fmt(y)}" width="{fmt(w)}" height="{fmt(h)}" rx="6" '
            f'fill="{PROP}" stroke="{PROP_EDGE}" stroke-width="4"/>'
        )
    if prop[0] == 'ball':
        _, cx, cy, r = prop
        return (
            f'<circle cx="{fmt(cx)}" cy="{fmt(cy)}" r="{fmt(r)}" fill="{PROP}" '
            f'stroke="{PROP_EDGE}" stroke-width="4"/>'
            f'<path d="M{fmt(cx - r + 8)},{fmt(cy - 12)} Q{fmt(cx)},{fmt(cy + 16)} '
            f'{fmt(cx + r - 8)},{fmt(cy - 12)}" fill="none" stroke="{PROP_EDGE}" '
            f'stroke-width="4" stroke-linecap="round"/>'
        )
    if prop[0] == 'wall':  # a wall's face at x; the wall goes on to the side given, off the frame
        _, x, side = prop
        left = x - 400 if side < 0 else x
        return (
            f'<rect x="{fmt(left)}" y="-400" width="400" height="{fmt(FLOOR + 403)}" '
            f'fill="{PROP}" stroke="{PROP_EDGE}" stroke-width="4"/>'
        )
    raise KeyError(prop[0])


def points_of(pic):
    """Every point that matters, with its radius: the figure and what it uses (a wall only by
    its face)."""
    out = []
    for kind, points, _, width, _ in pic.fig.strokes():
        r = R_HEAD if kind == 'head' else width / 2
        out += [(x, y, r) for x, y in points]
    for prop in pic.props:
        if prop[0] == 'rect':
            _, x, y, w, h = prop
            out += [(x, y, 2), (x + w, y, 2), (x, y + h, 2), (x + w, y + h, 2)]
        elif prop[0] == 'ball':
            _, cx, cy, r = prop
            out += [(cx, cy, r)]
    if pic.mirror:
        out = [(-x, y, r) for x, y, r in out]
    return out


def layout(pics):
    """One zoom and shift for both pictures of an exercise (so nothing jumps between them): as
    close as the frame allows, the floor where it is, and what matters out of the button's
    corner when the pose allows it. Returns (zoom, shift, whether the corner is clear)."""
    allp = [p for pic in pics for p in points_of(pic)]
    cx_, cy_ = CORNER
    z = MAX_ZOOM
    while z >= MIN_ZOOM - 1e-9:
        top = min(FLOOR + z * (y - r - FLOOR) for x, y, r in allp)
        lo = max(MARGIN - z * (x - r) for x, y, r in allp)
        hi = min(W - MARGIN - z * (x + r) for x, y, r in allp)
        low = [(x, r) for x, y, r in allp if FLOOR + z * (y + r - FLOOR) > cy_]
        corner = min((cx_ - 6 - z * (x + r) for x, r in low), default=hi)
        if top >= MARGIN and lo <= min(hi, corner):
            centre = W / 2 - z * (min(x - r for x, _, r in allp) + max(x + r for x, _, r in allp)) / 2
            return z, max(lo, min(centre, hi, corner)), True
        z -= 0.01
    # The pose is too wide for that: as large as it reads well, as far left as it fits.
    z = FALLBACK_ZOOM
    lo = max(MARGIN - z * (x - r) for x, y, r in allp)
    return z, lo, False


def corner_share(pic, z, tx):
    """The share of the figure's and props' points that end up under the button's corner."""
    ps = points_of(pic)
    inside = [1 for x, y, r in ps if z * x + tx > CORNER[0] and FLOOR + z * (y - FLOOR) > CORNER[1]]
    return len(inside) / len(ps)


def render(title, pic, z, tx):
    content = [draw_prop(p) for p in pic.props] + draw_figure(pic.fig)
    m = '-1' if pic.mirror else '1'
    zoom = f'translate({fmt(tx)} {fmt(FLOOR * (1 - z))}) scale({z:.3f}) scale({m} 1)'
    floor = (
        f'<line x1="20" y1="{fmt(FLOOR + 3)}" x2="{W - 20}" y2="{fmt(FLOOR + 3)}" '
        f'stroke="{FLOOR_C}" stroke-width="6" stroke-linecap="round"/>'
    )
    body = '\n    '.join(content)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">\n'
        f'  <title>{title}</title>\n'
        f'  <rect width="{W}" height="{H}" fill="{BACK}"/>\n'
        f'  {floor}\n'
        f'  <g transform="{zoom}">\n    {body}\n  </g>\n</svg>\n'
    )


# The exercises ---------------------------------------------------------------------------------

EX = {}
F = FLOOR

# Sentadilla isométrica en pared: the back on a wall, the feet a step ahead; then down to a seat.
WALL = 0.0
hx = WALL + R_HEAD + 2
a = ankle_on(hx + THIGH, F, 0)
arms_down = [('swing', 12, 24), ('swing', 12, 24)]
EX['Enver_Wall_Sit'] = ('Sentadilla isométrica en pared', [
    Picture(Side(hip_over(a, hx), 0, [('plant', a, 0, 1)] * 2, arms_down),
            [('foot_n', F), ('foot_f', F)], [('wall', WALL, -1)]),
    Picture(Side((hx, a[1] - SHIN), 0, [('plant', a, 0, 1)] * 2, [('swing', 24, 80)] * 2),
            [('foot_n', F), ('foot_f', F)], [('wall', WALL, -1)]),
])

# The same with a fitball between the lower back and the wall.
R = 50 * S
bx = WALL + 2 * R + TORSO_W / 2 - 4
a = ankle_on(bx + THIGH, F, 0)
h0, h1 = hip_over(a, bx), (bx, a[1] - SHIN)
EX['Enver_Wall_Sit_With_Ball'] = ('Sentadilla isométrica en pared con fitball', [
    Picture(Side(h0, 0, [('plant', a, 0, 1)] * 2, arms_down), [('foot_n', F), ('foot_f', F)],
            [('wall', WALL, -1), ('ball', WALL + R, h0[1] - 0.42 * TORSO, R)]),
    Picture(Side(h1, 0, [('plant', a, 0, 1)] * 2, [('swing', 24, 80)] * 2),
            [('foot_n', F), ('foot_f', F)],
            [('wall', WALL, -1), ('ball', WALL + R, h1[1] - 0.42 * TORSO, R)]),
])

# Media sentadilla sin peso: standing, arms ahead; hips back to a comfortable half squat.
a = ankle_on(0, F, 0)
forward = [('swing', 90, 90)] * 2
EX['Enver_Half_Squat'] = ('Media sentadilla sin peso', [
    Picture(Side(hip_over(a, -4), 0, [('plant', a, 0, 1)] * 2, forward),
            [('foot_n', F), ('foot_f', F)]),
    Picture(Side((-60, a[1] - 128 * S), 30, [('plant', a, 0, 1)] * 2, [('swing', 86, 86)] * 2),
            [('foot_n', F), ('foot_f', F)]),
])

# Zancada atrás sin peso: feet together, hands on the waist; a long step back, the back knee
# nearly on the floor.
front = ankle_on(0, F, 0)
hp0 = hip_over(front, -3)
waist = lambda hip: [('reach', (hip[0] + 6 * S, hip[1] - 22 * S), -1)] * 2
hp1 = (front[0] - THIGH, front[1] - SHIN)


def back_leg(hip, pitch=58):
    """The back foot on its toes, as far back as puts the back knee just off the floor."""
    lo, hi = 40.0, 175.0
    for _ in range(60):
        mid = (lo + hi) / 2
        ank = ankle_on(hip[0] - mid, F, pitch)
        try:
            k = knee(hip, ank, 1)
        except ValueError:
            hi = mid
            continue
        if k[1] + LIMB_W / 2 > F - 12:
            lo = mid  # the knee is too low: step further back
        else:
            hi = mid
    return ankle_on(hip[0] - lo, F, pitch)


EX['Enver_Reverse_Lunge'] = ('Zancada atrás sin peso', [
    Picture(Side(hp0, 0, [('plant', front, 0, 1), ('plant', ankle_on(-8, F, 0), 0, 1)], waist(hp0)),
            [('foot_n', F), ('foot_f', F)]),
    Picture(Side(hp1, 2, [('plant', front, 0, 1), ('plant', back_leg(hp1), 58, 1)], waist(hp1)),
            [('foot_n', F), ('foot_f', F)]),
])

# Subida al escalón sin peso: a foot on a step; then up on it, the other leg on its way up.
STEP_H, STEP_W = 74 * S, 165 * S
SX = 0.0
top = F - STEP_H
step = ('rect', SX, top, STEP_W, STEP_H + 3)
on_step = ankle_on(SX + 52 * S, top, 0)
floor_foot = ankle_on(SX - TOE[0] - FOOT_W / 2 - 6, F, 0)
hs0 = hip_over(floor_foot, SX - 8 * S, 0.99)
hs1 = hip_over(on_step, on_step[0] - 6)
EX['Enver_Step_Up'] = ('Subida al escalón sin peso', [
    Picture(Side(hs0, 12, [('plant', on_step, 0, 1), ('plant', floor_foot, 0, 1)],
                 [('swing', -22, -4), ('swing', 26, 48)]),
            [('foot_n', top), ('foot_f', F)], [step]),
    Picture(Side(hs1, 6, [('plant', on_step, 0, 1), ('swing', 18, -62, 28)],
                 [('swing', 24, 46), ('swing', -20, -2)]),
            [('foot_n', top)], [step]),
])

# Elevación de talones de pie sin peso: hands on a wall ahead, flat feet; then up on the toes.
toe_x = 0.0
flat = ankle_on(toe_x - TOE[0], F, 0)
PITCH = 48
up = ankle_on(toe_x - rot(TOE, PITCH)[0], F, PITCH)
hc0 = hip_over(flat, flat[0] - 10, 0.999)
hc1 = hip_over(up, up[0] - 6, 0.999)
LEAN = 8
WALL2 = hc0[0] + math.sin(rad(LEAN)) * TORSO + 0.93 * (UPPER + FORE) + LIMB_W / 2


def hand(hip, t):
    sh = add(hip, (math.sin(rad(t)) * TORSO, -math.cos(rad(t)) * TORSO))
    return [('reach', (WALL2 - LIMB_W / 2, sh[1] + 14 * S), -1)] * 2

EX['Enver_Calf_Raise'] = ('Elevación de talones de pie sin peso', [
    Picture(Side(hc0, LEAN, [('plant', flat, 0, 1)] * 2, hand(hc0, LEAN)),
            [('foot_n', F), ('foot_f', F)], [('wall', WALL2, 1)]),
    Picture(Side(hc1, LEAN, [('plant', up, PITCH, 1)] * 2, hand(hc1, LEAN)),
            [('foot_n', F), ('foot_f', F)], [('wall', WALL2, 1)]),
])

# Zancada lateral sin peso, from the front: feet together, hands together at the chest; a long
# step to one side, that knee bent, the other leg straight.
C = 0.0
fr = lambda x: (x, F - FOOT_W / 2 - 12 * S)
f_r0, f_l0 = fr(C + 16 * S), fr(C - 16 * S)
hipf0 = (C, f_r0[1] - math.sqrt((0.995 * LEG) ** 2 - (1 * S) ** 2))
chest = lambda hip, lean: [((hip[0] + 4 * S, hip[1] - TORSO * math.cos(rad(lean)) + 44 * S))] * 2
f_r1 = fr(C + 178 * S)
hx1 = C + 116 * S
# the straight leg reaches its foot (which stays); the hip as low as that leg allows
dx = (hx1 - 15 * S) - f_l0[0]
hipf1 = (hx1, f_l0[1] - math.sqrt((0.99 * LEG) ** 2 - dx * dx))
EX['Enver_Side_Lunge'] = ('Zancada lateral sin peso', [
    Picture(Front(hipf0, (f_r0, f_l0), [(C + 4 * S, hipf0[1] - TORSO + 44 * S)] * 2),
            [('foot_r', F), ('foot_l', F)]),
    Picture(Front(hipf1, (f_r1, f_l0), [(hx1 + 4 * S, hipf1[1] - TORSO * math.cos(rad(18)) + 44 * S)] * 2, 18),
            [('foot_r', F), ('foot_l', F)]),
])

# Plancha con elevación de pierna, facing left: forearms on the floor, a straight line to the
# toes; then one leg up.
SH = (0.0, F - LIMB_W / 2 - UPPER)
PP = 74


def plank_angle():
    lo, hi = 0.0, 30.0
    for _ in range(60):
        mid = (lo + hi) / 2
        a_ = rad(mid)
        hip = add(SH, (-math.cos(a_) * TORSO, math.sin(a_) * TORSO))
        ank = add(hip, (-math.cos(a_) * LEG, math.sin(a_) * LEG))
        b = max(foot(ank, PP)[0][1], foot(ank, PP)[1][1]) + FOOT_W / 2
        lo, hi = (mid, hi) if b < F else (lo, mid)
    return lo


A = plank_angle()
hipp = add(SH, (-math.cos(rad(A)) * TORSO, math.sin(rad(A)) * TORSO))
k = -(90 - A)
elbows = [('swing', 0, 90)] * 2
EX['Enver_Plank_Leg_Raise'] = ('Plancha con elevación de pierna', [
    Picture(Side(hipp, 90 - A, [('swing', k, k, PP)] * 2, elbows, h=-4),
            [('foot_n', F), ('foot_f', F), ('elbow_n', F), ('hand_n', F)], mirror=True),
    Picture(Side(hipp, 90 - A, [('swing', k - 17, k - 17, 34), ('swing', k, k, PP)], elbows, h=-4),
            [('foot_f', F), ('elbow_n', F), ('hand_n', F)], mirror=True),
])

# Sentadilla a una pierna hasta un banco: on one leg, the other ahead, arms ahead; down until the
# glutes touch the bench behind.
a = ankle_on(0, F, 0)
BENCH_TOP = F - 112 * S
hq1 = (-64 * S, BENCH_TOP - TORSO_W / 2)
bench = ('rect', hq1[0] - 150 * S, BENCH_TOP, 140 * S, F - BENCH_TOP + 3)
EX['Enver_Single_Leg_Squat_To_Bench'] = ('Sentadilla a una pierna hasta un banco', [
    Picture(Side(hip_over(a, -4), 4, [('plant', a, 0, 1), ('swing', 40, 40, -10)], forward),
            [('foot_n', F)], [bench]),
    Picture(Side(hq1, 34, [('plant', a, 0, 1), ('swing', 82, 82, -10)], [('swing', 84, 86)] * 2),
            [('foot_n', F), ('hip', BENCH_TOP)], [bench]),
])

# Caminar: two moments of a stride.
ahead, behind = ankle_on(64 * S, F, -16), ankle_on(-74 * S, F, 34)
hw = (0.0, max(hip_over(ahead, 0)[1], hip_over(behind, 0)[1]))
step_a = [('plant', ahead, -16, 1), ('plant', behind, 34, 1)]
EX['Enver_Walking'] = ('Caminar', [
    Picture(Side(hw, 4, step_a, [('swing', -24, -6), ('swing', 24, 54)]),
            [('foot_n', F), ('foot_f', F)]),
    Picture(Side(hw, 4, step_a[::-1], [('swing', 24, 54), ('swing', -24, -6)]),
            [('foot_n', F), ('foot_f', F)]),
])


if __name__ == '__main__':
    out = Path(sys.argv[1])
    for ex, (title, pics) in EX.items():
        for i, pic in enumerate(pics):
            check(f'{ex}/{i}', pic)
        z, tx, clear = layout(pics)
        (out / ex).mkdir(parents=True, exist_ok=True)
        shares = []
        for i, pic in enumerate(pics):
            (out / ex / f'{i}.svg').write_text(render(title, pic, z, tx))
            shares.append(corner_share(pic, z, tx))
        print(f'{ex:34} zoom {z:.2f} corner clear: {clear}  under it: '
              + ', '.join(f'{s:.0%}' for s in shares))
