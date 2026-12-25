// Every movement on the site, as a pose for a moment in time. Each loops: pose(t + period) is the same pose further down the hill.
import { Vector3 } from 'three';
import { LEG } from './skier.js';

const { sin, cos, tan, atan, atan2, abs, sign, PI, floor, min, max, sqrt } = Math;
const deg = r => r * 180 / PI, rad = d => d * PI / 180;
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x, from, to) => x <= from || x >= to ? 0 : sin(PI * (x - from) / (to - from)) ** 2;
const wrap = x => ((x + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
const P = (x, y, z) => new Vector3(x, y, z);
/** Values eased between keyframes [time, {…}], looping over `period`. */
const keys = (list, t) => {
  let i = list.findIndex(k => k[0] > t); if (i < 1) i = i ? list.length - 1 : 1;
  const [a, A] = list[i - 1], [b, B] = list[i], u = smooth(a, b, t), out = {};
  const blend = (x, y) => Array.isArray(x) ? x.map((v, n) => blend(v, y[n])) : typeof x === 'number' ? mix(x, y, u) : u < .5 ? x : y;
  for (const k of Object.keys({ ...A, ...B })) out[k] = blend(A[k] ?? B[k], B[k] ?? A[k]);
  return out;
};

// ------------------------------------------------------------------ linked turns

const TURN = {
  period: 4.4, speed: 5, across: 55, lean: 32, stack: .7, legIn: .66, legOut: .84, skid: 8, separate: .35, width: .3, wedge: 0, plant: 1, fore: 0,
  aframe: 0, hike: .3, flex: .1, bend: null, open: null, late: 0, up: 0, bumps: 0, sink: 0, lead: .06, sharp: 1,
};
/** Linked turns. phase 0: edge change, then a right turn; pi: edge change, then a left turn. */
const turns = q => {
  q = { ...TURN, ...q };
  const w = 2 * PI / q.period, H = tan(rad(q.across)), A = H * q.speed / w;
  return {
    period: q.period, ground: { kind: q.bumps ? 'bumps' : q.sink ? 'powder' : 'piste', size: q.bumps, length: q.speed * q.period, wide: A }, turns: true,
    pose(t) {
      const a = w * t, s = sin(a), k = sign(s) * abs(s) ** q.sharp, path = deg(atan(H * cos(a)));
      const yaw = path - k * q.skid, inside = s > 0 ? 1 : 0, n = abs(k), half = ((a % PI) + PI) % PI / PI;   // half: 0 to 1 through one turn
      const y = q.bumps ? -q.bumps * cos(2 * a) / 2 + q.bumps / 2 : 0;
      const pose = {
        at: P(A * s, y - q.sink * (.4 + .6 * n), q.speed * t), yaw, width: q.width, lean: k * q.lean, bank: k * q.lean * (1 - q.stack), hike: k * q.lean * q.hike,
        leg: q.bumps ? q.legOut - y * .95 : mix(q.legIn, q.legOut, n) + q.up * bump(half < .5 ? half : half - 1, -.22, .22),
        pelvis: -yaw * q.separate * .5 + k * q.late * .5, torso: q.open !== null ? -k * q.open : -yaw * q.separate, bend: q.bend, fore: q.fore, flex: q.flex,
        look: path * (1 - q.separate) * .5 - k * 18, wedge: typeof q.wedge === 'function' ? q.wedge(half) : q.wedge,
        lead: inside ? [0, q.lead * n] : [q.lead * n, 0], knee: [0, 0], lift: [0, 0], skiPitch: [0, 0], skiYaw: [0, 0], hands: [null, null], poles: [null, null],
        plant: [q.plant * bump(wrap(a - PI), -.75, .4), q.plant * bump(wrap(a), -.75, .4)],
      };
      pose.knee[inside] = -k * q.aframe;
      q.extra?.(pose, { s, k, n, half, inside, outside: 1 - inside, a, t });
      return pose;
    },
  };
};

// ------------------------------------------------------------------ straight, sideways and stopping

const glide = (q = {}) => ({
  period: q.period || 3, ground: { kind: 'piste', length: (q.speed ?? 4) * (q.period || 3) },
  pose(t) {
    const u = t / (q.period || 3) % 1, a = 2 * PI * u;
    return { at: P(0, 0, (q.speed ?? 4) * t), leg: .74, width: .26, ...q.pose, ...q.move?.(a, u, t) };
  },
});

/** Skis across the hill (tips to +x, downhill on the skier's right), moving by `path`. */
const across = q => ({
  period: q.period, ground: { kind: 'piste', length: q.length || 0, still: q.still },
  pose(t) {
    const n = floor(t / q.period), u = t / q.period - n, m = q.move(u);
    const p = { width: .22, leg: .74, torso: -30, pelvis: -14, look: 45, yaw: 90, ...m };
    p.at = P(m.x || 0, m.y || 0, (m.z || 0) + n * (q.length || 0));
    return p;
  },
});

// ------------------------------------------------------------------ jumps, boxes, the halfpipe

const JUMP = { length: 30, speed: 7.5, lip: 10, land: 19, end: 24, height: 1.1, table: .75 };
export const jumpHeight = (z, j = JUMP) => {
  z = ((z % j.length) + j.length) % j.length;
  if (z < 5.5) return 0;
  if (z <= j.lip) return j.height * ((z - 5.5) / (j.lip - 5.5)) ** 2;
  if (z < 16.5) return z < j.lip + .25 ? mix(j.height, j.table, (z - j.lip) / .25) : j.table;
  return j.table * (1 - smooth(16.5, j.end, z));
};
const slopeAt = (h, z) => { const d = .15, k = (h(z + d) - h(z - d)) / (2 * d); return P(0, 1, -k).normalize(); };

const jump = (q = {}) => {
  const T = JUMP.length / JUMP.speed, loops = q.loops || 1;
  return {
    period: T * loops, ground: { kind: 'jump', length: JUMP.length },
    pose(t) {
      const n = floor(t / T), z = (t / T - n) * JUMP.length, fly = (z - JUMP.lip) / (JUMP.land - JUMP.lip), air = fly > 0 && fly < 1;
      const y0 = JUMP.height, y1 = jumpHeight(JUMP.land), pop = q.pop ?? 1.25;
      const y = air ? mix(y0, y1, fly) + 4 * pop * fly * (1 - fly) : jumpHeight(z);
      const from = P(0, 1, -.32).normalize(), to = slopeAt(jumpHeight, JUMP.land);
      const up = air ? from.lerp(to, smooth(0, .9, fly)) : slopeAt(jumpHeight, z);
      const spin = q.spin ? q.spin * smooth(-.02, .93, fly) : 0, start = (q.start || 0) + (q.spin || 0) * n;
      const crouch = bump(z, 5, JUMP.lip + .4), land = bump(z, JUMP.land - .3, JUMP.land + 4.5), tuck = air ? sin(PI * fly) ** .8 : 0;
      const pose = {
        at: P(0, y, z + n * JUMP.length), up, yaw: start + spin, width: .3, leg: .77 - .1 * crouch - .15 * land - (q.tuck ?? .14) * tuck, bend: 24 + 10 * crouch + 14 * land + (q.fold ?? 8) * tuck,
        look: q.spin || q.start ? null : 0, hands: [[.3, -.3 + .1 * tuck, -.24 - .1 * tuck], [.3, -.3 + .1 * tuck, .24 + .1 * tuck]], fore: q.fore || 0,
      };
      if (q.spin) {
        const wind = bump(z, 5.5, JUMP.lip + .3) * 28 * -sign(q.spin), lead = air ? sign(q.spin) * 32 * sin(PI * min(1, fly * 1.1)) : 0;
        pose.torso = wind + max(-40, min(40, lead)); pose.pelvis = pose.torso * .4;
      }
      q.extra?.(pose, { fly, air, tuck, z, n, crouch, land });
      return pose;
    },
  };
};

export const BOX = { length: 22, from: 8, to: 14.5, height: .38 };
const slide = q => {
  const speed = 4.6, T = BOX.length / speed;
  return {
    period: T, ground: { kind: q.rail ? 'rail' : 'box', length: BOX.length },
    pose(t) {
      const n = floor(t / T), z = (t / T - n) * BOX.length;
      const on = smooth(BOX.from - 1.1, BOX.from + .3, z) * (1 - smooth(BOX.to, BOX.to + 1.1, z)), hop = bump(z, BOX.from - 1.5, BOX.from + .5) * .16 + bump(z, BOX.to - .2, BOX.to + 1.6) * .05;
      const p = {
        at: P(0, BOX.height * on + hop, z + n * BOX.length), yaw: 88 * on * (q.straight ? 0 : 1), width: mix(.3, .42, on), leg: .77 - .1 * on - .1 * bump(z, BOX.to + .4, BOX.to + 4),
        torso: -48 * on * (q.straight ? 0 : 1), pelvis: -12 * on, look: 0, hands: [[.24, -.24, -.3], [.24, -.24, .3]],
      };
      q.extra?.(p, { on, z });
      return p;
    },
  };
};

export const PIPE = { radius: 4.2 };
const pipe = {
  period: 5, ground: { kind: 'pipe', length: 15 },
  pose(t) {
    const a = 2 * PI * t / 5, lift = 78, k = sin(a), wall = rad(lift) * k, R = PIPE.radius;
    const rise = max(0, abs(k) - .86) / .14, dx = rad(lift) * cos(a) * 2 * PI / 5 * R, yaw = deg(atan2(dx, 3));
    return {
      at: P(R * sin(wall), R * (1 - cos(wall)) + rise * .55, 3 * t), up: P(-sin(wall), cos(wall), 0), yaw, width: .28,
      leg: .78 - .13 * (1 - abs(k)) - .14 * rise, look: null, torso: -Math.sign(yaw) * 14, hands: [[.32, -.26, -.24], [.32, -.26, .24]], bend: 26 + 8 * rise,
    };
  },
};

// ------------------------------------------------------------------ catalogue: lesson -> right and wrong ways

const carved = { period: 4.6, speed: 7, across: 48, lean: 52, stack: .62, legIn: .6, legOut: .84, skid: 0, separate: .18, width: .36, flex: .22, hike: .22, lead: .1 };
const easy = { period: 6, speed: 3.2, across: 58, lean: 14, skid: 16, separate: .15, plant: 0, width: .28, legIn: .74, legOut: .8, lead: .02, flex: 0 };
const short = { period: 2.1, speed: 4.2, across: 50, lean: 34, skid: 14, separate: .85, legIn: .64, legOut: .8, width: .24 };
const wedged = { period: 6.4, speed: 2.4, across: 48, lean: 9, skid: 0, separate: .1, plant: 0, width: .62, wedge: 17, legIn: .73, legOut: .77, lead: 0, flex: 0 };
const lifted = (which, height, tip) => (p, m) => {
  const i = m[which]; p.lift[i] = height * m.n; p.skiPitch[i] = -tip * m.n;
};
const stay = (pose, move) => glide({ speed: 0, period: 4, pose, move });
const bob = (low, high) => a => ({ leg: mix(high, low, .5 - .5 * cos(a)) });
const wideArms = [[.12, -.02, -.42], [.12, -.02, .42]], acrossPoles = [[0, .05, 1], [0, .05, -1]];
const back = { fore: -.24, bend: 40, legIn: .6, legOut: .66 };

export const LESSONS = {
  // First slides
  'boot-fitting': { gear: 'boot' },
  'athletic-stance': { view: 'side', right: glide({ pose: {}, move: bob(.69, .81), speed: 3 }), wrong: glide({ pose: { fore: -.24, bend: 44 }, move: bob(.6, .66), speed: 3 }) },
  'side-stepping': { view: 'front', right: across({
    period: 2.6, length: -.62, move: u => {
      // the uphill (left) ski steps up, then the downhill ski follows
      const a = smooth(.05, .4, u), b = smooth(.55, .9, u);
      return { z: -.31 * (a + b), width: .24 + .31 * (a - b) * 2 * .5, lean: -7, bank: 0, leg: .78, look: 70, torso: -10, pelvis: 0, lift: [.13 * bump(u, .05, .4), .13 * bump(u, .55, .9)], plant: [bump(u, .4, 1.1), bump(u, -.1, .5)] };
    } }) },
  'getting-up': { view: 'side', right: across({
    period: 6, move: u => ({ ...keys([
      [0, { lean: -80, leg: .5, bank: -52, hike: -45, bend: 30, hands: [[.1, -.5, -.3], [.3, -.2, .3]] }],
      [.2, { lean: -80, leg: .5, bank: -50, hike: -45, bend: 34, hands: [[.1, -.5, -.3], [.3, -.2, .3]] }],
      [.45, { lean: -46, leg: .5, bank: -20, hike: -20, bend: 60, hands: [[.1, -.55, -.2], [.4, -.4, .1]] }],
      [.68, { lean: -9, leg: .62, bank: 0, hike: 0, bend: 46, hands: [[.36, -.33, -.17], [.36, -.33, .17]] }],
      [.85, { lean: -5, leg: .77, bank: 0, hike: 0, bend: 22, hands: [[.36, -.33, -.17], [.36, -.33, .17]] }],
      [1, { lean: -5, leg: .77, bank: 0, hike: 0, bend: 22, hands: [[.36, -.33, -.17], [.36, -.33, .17]] }]], u), torso: 0, pelvis: 0, look: 80 }) }) },
  'straight-run': { view: 'front', right: glide({ pose: { leg: .77 }, speed: 4 }), wrong: glide({ pose: { fore: -.22, leg: .62, bend: 42, hands: [[.1, -.42, -.24], [.1, -.42, .24]] }, speed: 4 }) },
  'gliding-wedge': { view: 'front', right: glide({ period: 5, speed: 2, move: a => ({ width: .56 + .16 * (.5 - .5 * cos(a)), wedge: 13 + 8 * (.5 - .5 * cos(a)), leg: .76, hands: [null, null] }) }), wrong: glide({ period: 5, speed: 2, pose: { width: .62, wedge: 20, fore: -.24, leg: .62, bend: 44 } }) },
  // First turns
  'wedge-turns': { view: 'front', right: turns(wedged), wrong: turns({ ...wedged, stack: -.6, lean: 5, open: 28 }) },
  'fore-aft-balance': { view: 'side', right: glide({ period: 4, speed: 3, move: a => ({ fore: .07 * sin(a), leg: .75, bend: 26 - 8 * sin(a) }) }), wrong: glide({ pose: { fore: -.27, leg: .63, bend: 46 }, speed: 3 }) },
  'shuffle': { view: 'side', right: glide({ period: 1.6, speed: 2.2, move: a => ({ lead: [.17 * sin(a), -.17 * sin(a)], leg: .75, hands: [[.34 - .1 * sin(a), -.33, -.17], [.34 + .1 * sin(a), -.33, .17]] }) }), wrong: glide({ period: 1.6, speed: 2.2, pose: { fore: -.24, bend: 44 }, move: a => ({ lead: [.04 * sin(a), -.04 * sin(a)], leg: .62 }) }) },
  'hopping': { view: 'side', right: glide({ period: 1.7, speed: 2.4, move: (a, u) => { const j = max(0, sin(PI * (u - .3) / .4)) * (u > .3 && u < .7 ? 1 : 0); return { lift: [.16 * j, .16 * j], leg: .78 - .13 * bump(u, 0, .34) - .12 * bump(u, .64, .98) - .07 * j, fore: .01 }; } }), wrong: glide({ period: 1.7, speed: 2.4, pose: { fore: -.18, bend: 44 }, move: (a, u) => { const j = u > .3 && u < .7 ? sin(PI * (u - .3) / .4) : 0; return { lift: [.12 * j, .12 * j], skiPitch: [16 * j, 16 * j], leg: .66 }; } }) },
  'side-slipping': { view: 'front', right: across({ period: 5, length: 4, move: u => { const slip = .5 + .5 * cos(2 * PI * u); return { z: 4 * u + .55 * sin(2 * PI * u), lean: -4 - 12 * (1 - slip), bank: 0, leg: .75 }; } }), wrong: across({ period: 5, length: 4, move: u => ({ z: 4 * u, lean: -13, bank: -26, hike: -14, leg: .75, torso: 20 }) }) },
  'garlands': { view: 'front', right: across({ period: 5, length: 5, move: u => { const a = 2 * PI * u, y = 62 + 26 * cos(a); return { x: 9 * u + 1 * sin(a), z: 5 * u - .85 * sin(a), yaw: y, lean: -7 - 9 * smooth(.45, .85, u) * (1 - smooth(.85, 1, u)), bank: 0, torso: -y * .25, pelvis: 0, look: y * .6, wedge: 7 * bump(u, .1, .7), width: .3 + .14 * bump(u, .1, .7) }; }, still: true }) },
  'wedge-christie': { view: 'front', right: turns({ ...easy, period: 6.2, speed: 3, lean: 16, width: .36, wedge: h => 13 * (bump(h, -.3, .5) + bump(h, .8, 1.4)) }), wrong: turns({ ...easy, period: 6.2, speed: 3, lean: 9, wedge: 17, width: .6, fore: -.2 }) },
  // Parallel skiing
  'skidded-parallel': { view: 'front', right: turns({ ...easy, period: 5.2, speed: 4, lean: 23, skid: 20, plant: .8, separate: .35 }), wrong: turns({ ...easy, period: 5.2, speed: 4, lean: 14, stack: -.4, open: 38, skid: 34 }) },
  'outside-ski-pressure': { view: 'front', right: turns({ lean: 36, stack: .8, extra: lifted('inside', .03, 0) }), wrong: turns({ lean: 30, stack: -.15, hike: 1 }), mark: 'outside' },
  'edging-slip-stop': { view: 'front', right: across({ period: 4, length: 2.2, move: u => { const slip = smooth(.05, .2, u) * (1 - smooth(.5, .62, u)); return { z: 2.2 * smooth(.08, .62, u), lean: -17 + 13 * slip, bank: 0, leg: .74 }; } }), wrong: across({ period: 4, length: 2.2, move: u => ({ z: 2.2 * u, lean: -10, bank: -30, hike: -12, leg: .76 }) }) },
  'hockey-stops': { view: 'front', right: {
    period: 5, ground: { kind: 'piste', length: 13 }, pose(t) {
      const n = floor(t / 5), u = t / 5 - n, go = smooth(.34, .5, u), stop = smooth(.36, .66, u), z = u < .4 ? u / .4 * 9 : 9 + 4 * (1 - (1 - min(1, (u - .4) / .26)) ** 2), again = smooth(.86, 1, u), k = go * (1 - again);
      return { at: P(0, 0, z + 13 * n), yaw: 88 * k, lean: -(26 * bump(u, .38, .8) + 6 * k), bank: 0, leg: .77 - .1 * bump(u, .36, .8), torso: -52 * k, pelvis: -24 * k, look: 0, width: .28, plant: [0, 0], fore: 0, speed: 1 - stop };
    } }, wrong: {
    period: 5, ground: { kind: 'piste', length: 13 }, pose(t) {
      const n = floor(t / 5), u = t / 5 - n, k = smooth(.34, .5, u) * (1 - smooth(.86, 1, u));
      return { at: P(0, 0, 13 * (n + smooth(-.4, 1.25, u))), yaw: 70 * k, lean: -13 * k, bank: -34 * k, hike: -16 * k, leg: .74, torso: 10 * k, look: 60 * k, width: .28 };
    } } },
  'inside-leg-management': { view: 'front', right: turns({ ...carved, lean: 46 }), wrong: turns({ ...carved, lean: 36, aframe: .8, stack: .4 }), mark: 'inside' },
  'line-choice-vision': { view: 'front', props: 'gates', right: turns({ ...easy, period: 5.2, speed: 5, lean: 30, skid: 8, separate: .3 }) },
  'skating': { view: 'front', right: {
    period: 2.6, ground: { kind: 'piste', length: 7.8 }, pose(t) {
      const a = 2 * PI * t / 2.6, s = sin(a), i = s > 0 ? 0 : 1, n = abs(s), side = i ? -1 : 1;   // gliding on ski i
      const p = { at: P(.42 * s, 0, 3 * t), yaw: 0, width: .3 + .34 * (1 - n), skiYaw: [17, -17], leg: .72 + .08 * n, lift: [0, 0], lead: [0, 0], skiPitch: [0, 0], lean: 0, bank: 0, fore: .03, look: 0, bend: 34, torso: 14 * s, hands: [[.3 + .22 * s, -.3, -.2], [.3 - .22 * s, -.3, .2]] };
      p.lift[1 - i] = .15 * n; p.lead[1 - i] = -.2 * n; return p;
    } } },
  'mini-wedge': { view: 'front', right: turns({ lean: 26, across: 50, skid: 12 }), wrong: turns({ lean: 20, across: 50, skid: 12, wedge: h => 11 * (bump(h, -.4, .5) + bump(h, .72, 1.5)), width: .36 }) },
  'lazy-leg': { view: 'front', right: turns({ lean: 34 }), wrong: turns({ lean: 28, extra: (p, m) => { p.lead[m.inside] = .28 * m.n; p.skiYaw[m.inside] = m.k * 13; p.knee[m.inside] = -m.k * .5; } }), mark: 'inside' },
  'backseat': { view: 'side', right: turns({ lean: 28 }), wrong: turns({ lean: 22, ...back, skid: 18 }) },
  // How a turn works
  'turn-phases': { view: 'behind', phases: true, right: turns({ ...carved, period: 6, speed: 5, lean: 42 }) },
  'skill-rotary': { view: 'top', right: turns({ ...short, period: 3.2, lean: 22, skid: 24 }), wrong: turns({ ...short, period: 3.2, lean: 18, skid: 24, separate: 0, open: 35, stack: 0 }) },
  'skill-pressure': { view: 'side', right: turns({ lean: 36, legIn: .58, legOut: .84 }), wrong: turns({ lean: 30, legIn: .85, legOut: .85, separate: .1, bend: 14 }) },
  'skill-edging': { view: 'behind', right: turns({ ...carved, lean: 48 }), wrong: turns({ ...carved, lean: 30, stack: -.1, skid: 16 }) },
  'dirt': { view: 'behind', right: turns({ lean: 34 }) },
  'upper-lower-separation': { view: 'top', right: turns({ ...short, period: 3, separate: .95 }), wrong: turns({ ...short, period: 3, separate: 0, open: 14, stack: .2 }) },
  'chair-leg-rotation': { view: 'front', chair: true, right: stay({ leg: .5, bend: 6, fore: -.36, width: .3, hands: [[.24, -.42, -.05], [.24, -.42, .05]], poles: [[.1, -1, -.1], [.1, -1, .1]] }, a => ({ skiYaw: [28 * sin(a), 28 * sin(a)], look: 0 })) },
  'over-rotation': { view: 'top', right: turns({ lean: 30, separate: .5 }), wrong: turns({ lean: 20, separate: 0, open: 45, skid: 28, stack: .1 }) },
  'z-turns': { view: 'top', right: turns({ lean: 28, period: 5, skid: 8 }), wrong: turns({ lean: 20, period: 5, skid: 44, sharp: .5, across: 62, open: 30 }) },
  // Carving
  'railroad-tracks': { view: 'behind', right: turns({ ...carved, period: 5, speed: 6, across: 16, lean: 21, legIn: .74, legOut: .8, plant: 0, separate: 0 }), wrong: turns({ ...carved, period: 5, speed: 6, across: 16, lean: 9, stack: -1.6, plant: 0, separate: 0, skid: 12 }) },
  'j-turns': { view: 'top', right: {
    period: 6, ground: { kind: 'piste', length: 0, still: true }, pose(t) {
      const u = ((t / 6) % 1 + 1) % 1, run = .3, k = smooth(run, .55, u) * (1 - smooth(.86, .97, u)), R = 7;
      const th = u < run ? 0 : (1 - (1 - min(1, (u - run) / .66)) ** 1.6) * rad(118);
      return { at: P(-R * (1 - cos(th)), 0, u < run ? 7 * (u / run - 1) : R * sin(th)), yaw: -deg(th), lean: 40 * k, bank: 13 * k, leg: .77 + .05 * k, width: .34, flex: .2, torso: 12 * k, look: -deg(th) - 25 * k };
    } } },
  'carving': { view: 'front', right: turns(carved), wrong: turns({ ...carved, lean: 26, skid: 26, stack: .1, open: 18 }) },
  'inclination-angulation': { view: 'front', right: turns({ ...carved, lean: 48, stack: .72 }), wrong: turns({ ...carved, lean: 38, stack: -.05, hike: 1, skid: 10 }) },
  'transition-mechanics': { view: 'behind', right: turns({ ...carved, legIn: .56 }), wrong: turns({ ...carved, lean: 34, up: .14, legIn: .78, skid: 14 }) },
  'stork-turns': { view: 'side', right: turns({ lean: 28, period: 5, speed: 4, plant: .4, extra: lifted('inside', .1, 13) }), wrong: turns({ lean: 24, period: 5, speed: 4, stack: -.1, ...back, extra: lifted('inside', .1, -14) }) },
  'one-ski': { view: 'front', right: turns({ lean: 15, period: 5.2, speed: 3.4, across: 42, plant: 0, width: .24, extra: p => { p.lift[0] = .27; p.skiPitch[0] = 6; p.lean += 5; p.hands = wideArms; } }) },
  'pole-drills': { view: 'front', right: turns({ lean: 32, stack: .9, plant: 0, extra: (p, m) => { for (const i of [0, 1]) { p.hands[i] = [.12, -.5, (i ? 1 : -1) * .3]; p.poles[i] = [-.35, -1, (i ? 1 : -1) * .5]; } } }), wrong: turns({ lean: 26, stack: -.1, plant: 0 }) },
  'white-pass-turns': { view: 'front', right: turns({ lean: 28, period: 5, speed: 4.5, plant: 0, extra: (p, m) => { const up = bump(m.half, -.1, .52); p.lift[m.outside] = .17 * up; p.skiPitch[m.outside] = -5 * up; } }) },
  'a-frame': { view: 'front', right: turns({ ...carved, lean: 42 }), wrong: turns({ ...carved, lean: 38, aframe: 1.25, width: .4, stack: .5 }), mark: 'inside' },
  'hip-dump': { view: 'behind', right: turns({ ...carved, lean: 46 }), wrong: turns({ ...carved, lean: 46, legOut: .66, legIn: .6, hike: .95, stack: 1.25, late: 22, open: 26 }) },
  'banking': { view: 'behind', right: turns({ ...carved, lean: 42 }), wrong: turns({ ...carved, lean: 36, stack: -.12, hike: 1, skid: 8 }) },
  // Short turns
  'pole-plant': { view: 'side', right: turns({ ...short, period: 2.8, lean: 28, plant: 1 }), wrong: turns({ ...short, period: 2.8, lean: 26, plant: 0, bend: 40, extra: p => { p.hands = [[.02, -.44, -.26], [.02, -.44, .26]]; } }) },
  'falling-leaf': { view: 'front', right: across({ period: 7, length: 5, move: u => { const a = 2 * PI * u; return { x: 2.6 * sin(a), z: 5 * u + .5 * -cos(2 * a) + .5, yaw: 90 - 10 * cos(a), lean: -6, bank: 0, fore: .07 * cos(a), leg: .75, look: cos(a) > 0 ? 60 : -30 }; } }) },
  'pivot-slips': { view: 'top', right: turns({ period: 5, speed: 1.8, across: 1, lean: 0, skid: 0, separate: 0, width: .22, plant: 1, legIn: .72, legOut: .76, extra: (p, m) => { const y = 90 * smooth(-.75, .75, sin(m.a + PI / 2)) * 2 - 90; p.yaw = y; p.torso = -y * .92; p.pelvis = -y * .45; p.look = 0; p.lean = -7 * y / 90; p.bank = 0; p.at.x = 0; } }), wrong: turns({ period: 5, speed: 1.8, across: 1, lean: 0, width: .22, plant: 0, extra: (p, m) => { const y = 90 * smooth(-.75, .75, sin(m.a + PI / 2)) * 2 - 90; p.yaw = y; p.torso = 12 * cos(m.a); p.pelvis = 0; p.look = y; p.lean = -9 * y / 90; p.bank = -18 * y / 90; p.at.x = 1.2 * sin(m.a); } }) },
  'pivot-turns': { view: 'behind', right: turns({ ...short, period: 2.7, speed: 2.6, across: 40, lean: 24, skid: 32, separate: .95 }), wrong: turns({ ...short, period: 2.7, speed: 2.6, across: 40, lean: 20, skid: 32, separate: 0, open: 30, stack: 0 }) },
  'dynamic-short-turns': { view: 'front', right: turns(short), wrong: turns({ ...short, separate: .1, open: 26, stack: .1, lean: 24 }) },
  'funnel-turns': { view: 'top', props: 'funnel', right: {
    period: 9, ground: { kind: 'piste', length: 36, repeatProps: true }, pose(t) {
      const n = floor(t / 9), u = t / 9 - n, wide = mix(1, .24, smooth(0, .85, u)) + .76 * smooth(.88, 1, u), a = 2 * PI * (u * 3 + 1.0 * u * u * 1), w = 2 * PI * (3 + 2 * u) / 9;
      const A = 2.7 * wide, s = sin(a), yaw = deg(atan2(A * w * cos(a), 4)), k = s;
      return { at: P(A * s, 0, 4 * t), yaw: yaw - k * 12, lean: k * 32, bank: k * 9, leg: .66 + .15 * abs(k), torso: -yaw * mix(.3, .85, u), pelvis: -yaw * .3, look: yaw * .2, width: .27, flex: .1, plant: [bump(wrap(a - PI), -.75, .4), bump(wrap(a), -.75, .4)] };
    } } },
  // The whole mountain
  'ice': { view: 'front', ice: true, right: turns({ lean: 30, stack: .9, skid: 6, legIn: .68, width: .34 }), wrong: turns({ lean: 28, stack: -.1, skid: 26, hike: 1 }) },
  'moguls': { view: 'side', right: turns({ period: 2.5, speed: 3.2, across: 40, lean: 16, skid: 16, separate: .9, width: .2, bumps: .42, legOut: .83 }), wrong: turns({ period: 2.5, speed: 3.2, across: 40, lean: 12, skid: 16, separate: .3, width: .2, bumps: .42, legOut: .83, extra: p => { p.leg = .8; p.fore = -.16; p.bend = 30; } }) },
  'dolphin-turns': { view: 'side', right: turns({ period: 3.4, speed: 5, across: 38, lean: 24, extra: (p, m) => { const h = bump(m.half < .5 ? m.half : m.half - 1, -.24, .24), rise = m.half > .5 ? 1 : -1; p.lift = [.24 * h, .24 * h]; p.skiPitch = [rise * 20 * h, rise * 20 * h]; p.leg -= .14 * h; } }) },
  'steeps': { view: 'side', slope: 34, right: turns({ ...short, period: 3.2, speed: 3, across: 64, lean: 30, skid: 18, separate: .8 }), wrong: turns({ ...short, period: 3.2, speed: 3, across: 64, lean: 32, stack: -.1, skid: 24, ...back, separate: .1 }) },
  'jump-turns': { view: 'front', slope: 34, right: turns({ period: 3.6, speed: 1.6, across: 12, lean: 0, plant: 1, width: .28, separate: .6, extra: (p, m) => { const f = ((m.a / PI) % 1 + 1) % 1, side = floor(m.a / PI) % 2 ? -1 : 1, u = smooth(.3, .62, f), j = bump(f, .28, .64), y = side * mix(80, -80, u); p.yaw = y; p.torso = -y * .75; p.pelvis = -y * .35; p.look = 0; p.lean = -11 * y / 80 * (1 - j); p.bank = 0; p.lift = [.26 * j, .26 * j]; p.leg = .78 - .15 * bump(f, .08, .34) - .12 * bump(f, .6, .9) - .1 * j; p.at.x = 0; p.plant = side > 0 ? [0, bump(f, .08, .6)] : [bump(f, .08, .6), 0]; } }) },
  'crud': { view: 'side', right: turns({ lean: 32, bumps: .16, sink: 0, width: .26, legOut: .8, period: 4 }), wrong: turns({ lean: 26, bumps: .16, width: .3, period: 4, extra: p => { p.leg = .82; p.fore = -.2; p.bend = 34; } }) },
  'powder': { view: 'front', right: turns({ period: 3.6, speed: 5, across: 40, lean: 26, stack: .5, skid: 3, width: .17, sink: .2, legIn: .62, legOut: .82, separate: .5 }), wrong: turns({ period: 3.6, speed: 5, across: 40, lean: 20, width: .46, sink: .2, ...back }) },
  'trees': { view: 'behind', props: 'trees', right: turns({ ...short, period: 3, speed: 3.6, across: 48 }) },
  // Air and park
  'switch': { view: 'front', right: turns({ ...easy, period: 5.4, speed: 3.4, lean: 14, across: 40, width: .34, extra: (p, m) => { p.yaw += 180; p.lean *= -1; p.bank *= -1; p.hike *= -1; const side = m.s > 0 ? 1 : -1, k = Math.tanh(m.s * 4); p.torso = 26 * k; p.pelvis = 8 * k; p.look = p.yaw + 82 * k; p.lead = [0, 0]; } }) },
  'straight-airs': { view: 'side', right: jump(), wrong: jump({ fore: -.2, extra: (p, m) => { if (m.air) p.skiPitch = [18 * m.tuck, 18 * m.tuck]; p.hands = [[-.1, .05, -.44], [-.1, .1, .44]]; } }) },
  'side-hits': { view: 'side', right: jump({ pop: .9, tuck: .2 }) },
  't-set': { view: 'front', right: jump({ spin: 180, loops: 2, extra: (p, m) => { const w = bump(m.z, 5, JUMP.lip + .8); p.hands = p.hands.map((h, i) => [mix(h[0], .05, w), mix(h[1], -.02, w), mix(h[2], (i ? 1 : -1) * .46, w)]); } }) },
  'spin-180': { view: 'front', right: jump({ spin: 180, loops: 2 }) },
  'butters': { view: 'side', right: glide({ period: 4.4, speed: 3, move: (a, u) => { const k = smooth(.2, .38, u) * (1 - smooth(.72, .82, u)), y = 360 * smooth(.24, .82, u); return { yaw: y, fore: .2 * k, bend: 22 - 4 * k, skiPitch: [-17 * k, -17 * k], lift: [.2 * k, .2 * k], leg: .76 - .06 * bump(u, .02, .28) - .06 * k, torso: 30 * bump(u, .16, .6) - 24 * bump(u, 0, .2), look: null, hands: wideArms }; } }) },
  'box-slides': { view: 'front', right: slide({}), wrong: slide({ extra: (p, m) => { p.lean = -14 * m.on; p.bank = -26 * m.on; } }) },
  'rails': { view: 'front', right: slide({ rail: true }), wrong: slide({ rail: true, extra: (p, m) => { p.leg += .06 * m.on; p.lean = -14 * m.on; p.bank = -28 * m.on; } }) },
  'grabs': { view: 'side', right: jump({ tuck: .27, fold: 42, extra: (p, m) => { p.grab = { hand: 1, foot: 1, x: -.08, z: .06, reach: m.air ? smooth(.12, .38, m.fly) * (1 - smooth(.66, .88, m.fly)) : 0 }; if (m.air) p.hands[0] = [.05, .12 * m.tuck, -.45]; } }) },
  'spin-360': { view: 'front', right: jump({ spin: 360, pop: 1.5 }) },
  'halfpipe': { view: 'front', right: pipe },
  // Coaching and ski care
  'cap-vak-teaching': { view: 'front', right: turns({ ...easy, lean: 20, across: 50 }) },
  'binding-mount': { gear: 'binding' }, 'hot-waxing': { gear: 'wax' }, 'edge-tuning': { gear: 'edge' }, 'base-repair': { gear: 'repair' }, 'stone-grinding': { gear: 'grind' },
};
