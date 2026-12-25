"""Line diagrams for the lessons, drawn from joint angles. Each diagram is a list of (svg, title, note)."""
from math import acos, atan2, cos, hypot, radians, sin

SNOW, BODY, FAR, RED = "var(--shade)", "var(--blue)", "var(--far)", "var(--red)"


def line(points, colour, width):
    d = " ".join(f"{x:.1f},{y:.1f}" for x, y in points)
    return f'<polyline points="{d}" fill="none" stroke="{colour}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def dot(p, r, colour):
    return f'<circle cx="{p[0]:.1f}" cy="{p[1]:.1f}" r="{r}" fill="{colour}"/>'


def dashed(a, b):
    return f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="var(--ink)" stroke-width="2.5" stroke-dasharray="6 6"/>'


def text(x, y, words, anchor="middle"):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}">{words}</text>'


def svg(*parts):
    return f'<svg viewBox="0 0 300 300" aria-hidden="true">{"".join(parts)}</svg>'


def move(p, length, degrees):
    """A point `length` away, `degrees` from straight up (positive to the right)."""
    return p[0] + length * sin(radians(degrees)), p[1] - length * cos(radians(degrees))


def knee(foot, hip, side, shin=62, thigh=62):
    """Two-bone leg: where the knee goes, bending towards `side` (1 right, -1 left)."""
    dx, dy = hip[0] - foot[0], hip[1] - foot[1]
    reach = min(hypot(dx, dy), shin + thigh - .1)
    bend = acos((shin**2 + reach**2 - thigh**2) / (2 * shin * reach))
    angle = atan2(dy, dx) + side * bend
    return foot[0] + shin * cos(angle), foot[1] + shin * sin(angle)


GROUND = f'<path d="M0 262H300V300H0Z" fill="{SNOW}"/>'


def side_skier(shin, thigh, torso, colour, foot=(140, 250)):
    """Seen from the side, moving right. Angles in degrees from upright, positive forward."""
    k = move(foot, 62, shin)
    hip = move(k, 62, thigh)
    neck = move(hip, 70, torso)
    head = move(neck, 24, torso - 8)
    elbow = move(neck, 34, 150)
    hand = move(elbow, 34, 95)
    ski = line([(40, 259), (238, 259), (258, 250)], "var(--ink)", 6)
    return ski + dashed((hip[0], hip[1]), (hip[0], 259)) + line([foot, k, hip, neck], colour, 19) + line([foot, (foot[0] + 22, 252)], "var(--ink)", 16) \
        + line([neck, elbow, hand], colour, 11) + dot(head, 17, "var(--ink)") + dot(hip, 7, "var(--bg)")


def rear_skier(outer_foot, pelvis, pelvis_tilt, torso, colour, inner_gap=60):
    """Seen from behind in a left turn, so the right leg is the outside leg. Tilt and torso lean left when negative."""
    inner_foot = (outer_foot[0] - inner_gap, outer_foot[1])
    across = (cos(radians(pelvis_tilt)) * 17, sin(radians(pelvis_tilt)) * 17)
    right, left = (pelvis[0] + across[0], pelvis[1] + across[1]), (pelvis[0] - across[0], pelvis[1] - across[1])
    k_out, k_in = knee(outer_foot, right, -1), knee(inner_foot, left, -1)
    neck = move(pelvis, 72, torso)
    head = move(neck, 25, torso / 2)
    out = []
    for foot, k, tone in ((inner_foot, k_in, FAR), (outer_foot, k_out, colour)):
        a = atan2(foot[1] - k[1], foot[0] - k[0]) - radians(90)
        out.append(line([(foot[0] - 15 * cos(a), foot[1] + 8 - 15 * sin(a)), (foot[0] + 15 * cos(a), foot[1] + 8 + 15 * sin(a))], "var(--ink)", 6))
    out += [line([inner_foot, k_in, left], FAR, 17), line([outer_foot, k_out, right], colour, 17), line([left, right], colour, 19), line([pelvis, neck], colour, 25)]
    for s in (-1, 1):
        shoulder = (neck[0] + s * 17 * cos(radians(torso)), neck[1] + 8 + s * 17 * sin(radians(torso)))
        elbow = move(shoulder, 34, s * 125)
        out.append(line([shoulder, elbow, move(elbow, 26, s * 60)], colour, 10))
    return "".join(out) + dot(head, 17, "var(--ink)")


def ski(centre, heading, length=88, colour="var(--ink)", width=9):
    """From above. Heading in degrees from straight down the page, positive to the right; the tip gets a red dot."""
    dx, dy = sin(radians(heading)) * length / 2, cos(radians(heading)) * length / 2
    tip = (centre[0] + dx, centre[1] + dy)
    return line([(centre[0] - dx, centre[1] - dy), tip], colour, width) + dot(tip, 5.5, RED)


def pair(centre, heading, gap=22, **kw):
    ox, oy = cos(radians(heading)) * gap / 2, -sin(radians(heading)) * gap / 2
    return ski((centre[0] - ox, centre[1] - oy), heading, **kw) + ski((centre[0] + ox, centre[1] + oy), heading, **kw)


def downhill(x=34):
    return f'<path d="M{x} 30V92M{x - 9} 80L{x} 94L{x + 9} 80" fill="none" stroke="var(--dim)" stroke-width="3"/>' + text(x - 14, 116, "downhill", "start")


def chest(centre, facing, colour=BODY):
    """Shoulders, arms and head from above."""
    c, s = cos(radians(facing)), sin(radians(facing))
    at = lambda x, y: (centre[0] + x * c + y * s, centre[1] - x * s + y * c)   # y is forward
    arms = "".join(line([at(sx * 32, 0), at(sx * 40, 34)], colour, 10) for sx in (-1, 1))
    arrow = line([at(0, 28), at(0, 66)], RED, 4) + line([at(-8, 55), at(0, 68), at(8, 55)], RED, 4)
    return arms + line([at(-30, 0), at(30, 0)], colour, 26) + dot(centre, 15, "var(--ink)") + arrow


def arc(r=95, start=-90, end=90, centre=(130, 150), colour="var(--dim)", width=3, dash=""):
    a, b = [(centre[0] + r * cos(radians(t)), centre[1] + r * sin(radians(t))) for t in (start, end)]
    return f'<path d="M{a[0]:.1f} {a[1]:.1f}A{r} {r} 0 0 1 {b[0]:.1f} {b[1]:.1f}" fill="none" stroke="{colour}" stroke-width="{width}" stroke-dasharray="{dash}"/>'


def on_arc(t, r=95, centre=(130, 150)):
    """Point on the turn and its heading; t runs from -90 (heading right) through 0 (straight down) to 90 (heading left)."""
    return (centre[0] + r * cos(radians(t)), centre[1] + r * sin(radians(t))), -t


def turn_phase(t):
    p, heading = on_arc(t)
    return svg(downhill(), arc(), pair(p, heading, length=74, gap=20))


def shins(inner_lean, hips, inner_colour):
    """Legs from the front, the inside of the turn on the right. The outside shin leans in 30 degrees."""
    out = [GROUND]
    for foot, lean, hip, tone in (((105, 250), 30, hips[0], BODY), ((175, 250), inner_lean, hips[1], inner_colour)):
        c, s = cos(radians(lean)), sin(radians(lean))
        out += [line([(foot[0] - 20 * c, foot[1] + 6 - 20 * s), (foot[0] + 20 * c, foot[1] + 6 + 20 * s)], "var(--ink)", 7),
                line([foot, move(foot, 92, lean), hip], tone, 24)]
    return svg(*out, line(hips, "var(--ink)", 26))


def wedge(half_angle, tip_gap):
    dx = tip_gap / 2 + sin(radians(half_angle)) * 60
    return svg(downhill(), ski((150 - dx, 150), half_angle, length=120), ski((150 + dx, 150), -half_angle, length=120))


STANCE = [
    (svg(GROUND, side_skier(24, -27, 30, BODY)), "Balanced", "Ankle, knee and hip all bend. The hips sit over the feet, with the shins resting on the boot tongues."),
    (svg(GROUND, side_skier(3, -62, 38, RED)), "Sitting back", "The shins are upright and the hips have dropped behind the heels, so the front of the ski is light."),
]
LEAN = [
    (svg(GROUND, rear_skier((205, 250), (119, 152), -8, 3, BODY)), "Angulated", "The legs tip in while the pelvis stays nearly level and the upper body stays more upright, so weight stays on the outside ski."),
    (svg(GROUND, rear_skier((205, 250), (121, 158), -35, -36, RED)), "Banking", "The whole body leans in as one piece. Weight falls towards the inside ski."),
    (svg(GROUND, rear_skier((205, 250), (95, 185), -32, 24, RED)), "Hip dump", "The hip drops to the inside and the pelvis tilts with it, so the outside leg can't be loaded well."),
]
PHASES = [
    (turn_phase(-62), "Initiation", "The skis flatten, change edges and start to point down the hill."),
    (turn_phase(0), "Shaping", "The skis pass through the fall line, the straightest way down, and pressure builds on the outside ski."),
    (turn_phase(66), "Release", "The skis come across the hill. Edge and pressure ease off so the next turn can start."),
]
TRACKS = [
    (svg(downhill(), arc(r=84), arc(r=106), pair(on_arc(20)[0], on_arc(20)[1], length=74)), "Carved", "Each ski travels along its own edge and leaves one thin line."),
    (svg(downhill(), arc(width=52, colour=SNOW), pair(on_arc(20)[0], on_arc(20)[1] - 32, length=74)), "Skidded", "The skis point further across the hill than they are travelling, so they brush a wide band of snow."),
]
SEPARATION = [
    (svg(downhill(), pair((165, 140), 78, length=150, gap=34), chest((165, 140), 12)), "Separated", "The legs turn the skis across the hill while the chest keeps facing down it."),
    (svg(downhill(), pair((165, 140), 78, length=150, gap=34), chest((165, 140), 78, RED)), "Turning as one block", "The shoulders have followed the skis, so there is no twist left to help start the next turn."),
]
WEDGES = [
    (wedge(13, 14), "Gliding wedge", "Tips close, tails a little apart, skis nearly flat."),
    (wedge(28, 14), "Braking wedge", "Tails pushed wider and the inside edges tipped in more."),
    (svg(downhill(), pair((150, 150), 0, length=120, gap=34)), "Parallel", "Both skis point the same way."),
]
SHINS = [
    (shins(30, [(182, 88), (222, 88)], FAR), "Matched", "Seen from the front, both shins lean by the same amount, so both skis are on matching edges."),
    (shins(2, [(142, 88), (190, 88)], RED), "A-frame", "The outside shin leans in but the inside shin stays upright. The legs make the shape of an A."),
]

FOR_LESSON = {
    "athletic-stance": STANCE, "fore-aft-balance": STANCE, "backseat": STANCE,
    "inclination-angulation": LEAN, "banking": LEAN, "hip-dump": LEAN,
    "turn-phases": PHASES, "transition-mechanics": PHASES,
    "carving": TRACKS, "railroad-tracks": TRACKS, "skidded-parallel": TRACKS, "skill-edging": TRACKS,
    "upper-lower-separation": SEPARATION, "pivot-slips": SEPARATION, "over-rotation": SEPARATION, "skill-rotary": SEPARATION,
    "gliding-wedge": WEDGES, "wedge-turns": WEDGES, "a-frame": SHINS,
}
