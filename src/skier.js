// The skier: game models hung on a skeleton that is solved from a short description of a pose.
//
// World axes: x across the hill, y away from the snow, z down the hill.
// Body frame: f forward, u up, r the skier's right; r = f x u.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { cos, sin, atan2, sqrt, min, max, abs, PI } = Math;
export const rad = d => d * PI / 180;
const clamp = (x, a, b) => min(b, max(a, x));

const SHIN = .43, THIGH = .44, UPPER_ARM = .3, FOREARM = .27, HIP_HALF = .095, SPINE = .47, SHOULDER = .185;
const SOLE = .043;          // snow to boot sole: ski, plate and binding
const ANKLE = [-.068, SOLE + .105];
export const LEG = SHIN + THIGH;

const PARTS = {
  ski: 'ski_sl_r15', binding: 'binding_race_plate_v2', bootL: 'boot_l_mondo275_v2', bootR: 'boot_r_mondo275_v2',
  helmet: 'helmet_allmountain', goggles: 'goggles_allmountain', pole: 'pole_allmountain', jacket: 'crowd_jacket_hooddown_hi',
};

const loaded = {};
export const load = (base, names) => loaded[base + JSON.stringify(names)] ??= fetchParts(base, names);
const fetchParts = async (base, names) => {
  const loader = new GLTFLoader(), entries = Object.entries(names);
  const files = await Promise.all(entries.map(([, file]) => loader.loadAsync(`${base}${file}.glb`)));
  return Object.fromEntries(entries.map(([key], i) => [key, files[i].scene]));
};

/** A frame from a forward and a rough up direction. */
export const frame = (f, u) => {
  f = f.clone().normalize();
  const r = f.clone().cross(u).normalize();
  return { f, u: r.clone().cross(f), r };
};
/** The same, but it keeps the up direction exactly. */
const along = (f, u) => { const r = f.clone().cross(u).normalize(); return { f: u.clone().cross(r), u: u.clone(), r }; };
const turn = (fr, axis, angle) => ({ f: fr.f.clone().applyAxisAngle(axis, angle), u: fr.u.clone().applyAxisAngle(axis, angle), r: fr.r.clone().applyAxisAngle(axis, angle) });
/** Pitch forward, roll to the right, yaw to the left; degrees, each about the frame's own axes. */
export const tilt = (fr, { yaw = 0, roll = 0, pitch = 0 }) => {
  fr = turn(fr, fr.u, rad(yaw));
  fr = turn(fr, fr.f, rad(roll));
  return turn(fr, fr.r, rad(-pitch));
};
const at = (o, fr, x, y, z) => o.clone().addScaledVector(fr.f, x).addScaledVector(fr.u, y).addScaledVector(fr.r, z);
const matrix = (o, fr) => new THREE.Matrix4().makeBasis(fr.f, fr.u, fr.r).setPosition(o);

/** The middle joint of a two-bone limb, bent towards `pole`. Moves `end` in when it is out of reach. */
const joint = (a, end, first, second, pole) => {
  const d = end.clone().sub(a), reach = clamp(d.length(), abs(first - second) + .01, first + second - .003);
  d.normalize();
  end.copy(a).addScaledVector(d, reach);
  const along = (first * first + reach * reach - second * second) / (2 * reach);
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, along).addScaledVector(side, sqrt(max(0, first * first - along * along)));
};

const REST = {
  yaw: 0, up: null, width: .24, wedge: 0, lean: 0, leg: .74, fore: 0, pelvis: 0, hike: null, torso: 0, bank: 0, bend: null, look: null,
  lift: [0, 0], lead: [0, 0], skiYaw: [0, 0], skiPitch: [0, 0], knee: [0, 0], roll: [0, 0], flex: 0, plant: [0, 0], hands: [null, null], poles: [null, null], grab: null,
};

/**
 * Joint positions from a pose. Pairs are [left, right]; angles in degrees; metres. Positive is to the skier's right,
 * except yaw and torso turns, which are positive to the left (seen from above, anticlockwise).
 *   at      point on the snow midway between the feet        yaw    where the skis point, from straight downhill
 *   up      snow normal, if not y                            wedge  how far each tail is pushed out
 *   lean    how far the legs tip into the turn               leg    ankle to hip, .5 folded to .86 straight
 *   fore    hips ahead of (or behind) their balanced place   pelvis, torso   turn away from the skis
 *   hike    pelvis tilt; follows the lean a little by default  bank   how far the chest tips sideways
 *   bend    chest pitch; follows the leg bend by default     look   where the head points, from downhill
 *   knee    pushes a knee sideways                           plant  1 when the pole tip is on the snow
 *   grab    { hand, foot, x, z, reach } takes a hand to a point on a ski
 */
export const solve = given => {
  const p = { ...REST, ...given };
  const up = p.up || V(0, 1, 0), level = along(V(sin(rad(p.yaw)), 0, cos(rad(p.yaw))), up);
  const s = Math.sign(p.lean) || 1, tipped = min(1, abs(p.lean) / 25);
  const legFrame = tilt(level, { roll: p.lean });
  // the outside leg carries the body: hang the pelvis off it as the lean grows
  const outside = -s * (p.width / 2 - HIP_HALF) * tipped;
  const pelvisAt = at(p.at, level, ANKLE[0] - .035 - (LEG - p.leg) * .22 + p.fore, ANKLE[1] * cos(rad(p.lean)), outside + ANKLE[1] * sin(rad(p.lean)) * .9)
    .addScaledVector(legFrame.u, p.leg);
  const pelvis = tilt(level, { yaw: p.pelvis, roll: p.hike ?? p.lean * .3 });
  const feet = [0, 1].map(i => {
    const side = i ? 1 : -1;
    const dir = tilt(level, { yaw: p.skiYaw[i] + side * p.wedge });   // tails out, tips in
    const base = at(p.at, level, p.lead[i], p.lift[i], side * p.width / 2);
    const hip = at(pelvisAt, pelvis, 0, 0, side * HIP_HALF);
    let roll = p.lean, ski, ankle, knee;
    for (let k = 0; k < 6; k++) {
      ski = tilt(turn(dir, dir.r, rad(p.skiPitch[i])), { roll: roll + p.roll[i] });
      const edge = p.lift[i] > .02 ? 0 : abs(sin(rad(roll + p.roll[i]))) * .036;
      const foot = base.clone().addScaledVector(up, edge);
      ankle = at(foot, ski, ANKLE[0], ANKLE[1], 0);
      const toward = dir.f.clone().multiplyScalar(1).addScaledVector(level.r, p.knee[i] + side * .06);
      const h = hip.clone();
      knee = joint(ankle, h, SHIN, THIGH, toward);
      const shin = knee.clone().sub(ankle).normalize();
      roll = atan2(shin.dot(dir.r), shin.dot(dir.u)) * 180 / PI;   // a ski boot ties the ski to the shin
      if (k === 5) return { base: foot, ski, ankle, knee, hip: h, shin, edge: roll + p.roll[i] };
    }
  });
  const fold = clamp((LEG - p.leg) / .3, 0, 1);
  const torso = tilt(level, { yaw: p.torso, roll: p.bank, pitch: p.bend ?? 15 + fold * 24 });
  const waist = at(pelvisAt, pelvis, 0, .06, 0), neck = at(waist, torso, 0, SPINE, 0);
  const lookFrame = p.look === null ? tilt(level, { yaw: p.torso, roll: p.bank * .4, pitch: 6 }) : tilt(frame(V(sin(rad(p.look)), 0, cos(rad(p.look))), up), { pitch: 6 });
  const head = at(at(neck, torso, .01, .05, 0), lookFrame, .035, .105, 0);
  const arms = [0, 1].map(i => {
    const side = i ? 1 : -1, plant = p.plant[i];
    const shoulder = at(waist, torso, 0, SPINE - .035, side * SHOULDER);
    const chest = tilt(level, { yaw: p.torso, roll: p.bank });
    const h = p.hands[i] || [.36 + plant * .12, -.33 + plant * .05, side * (.17 - plant * .03)];
    const g = p.grab && p.grab.hand === i && p.grab, hand = at(shoulder, chest, ...h);
    if (g) hand.lerp(at(feet[g.foot].base, feet[g.foot].ski, g.x, .07, g.z), g.reach);
    const elbow = joint(shoulder, hand, UPPER_ARM, FOREARM, chest.u.clone().multiplyScalar(-1).addScaledVector(chest.r, side * .7).addScaledVector(chest.f, -.35));
    let dir;
    const own = p.poles[i];
    if (own) dir = at(V(), chest, ...own).normalize();
    else {
      dir = at(V(), chest, -.62, -1, side * .22).normalize();
      if (plant > 0) dir.lerp(at(V(), chest, .3, -1, side * .1).normalize(), plant).normalize();
    }
    // a tip can touch the snow but not go through it
    const height = hand.clone().sub(p.at).dot(up), drop = -dir.dot(up) * 1.12;
    if (drop > height && height > 0 && !own) {
      const flat = dir.clone().addScaledVector(up, -dir.dot(up)).normalize(), down = min(.995, height / 1.12);
      dir = flat.multiplyScalar(sqrt(1 - down * down)).addScaledVector(up, -down);
    }
    return { shoulder, elbow, hand, dir };
  });
  return { p, up, level, pelvis, pelvisAt, torso, waist, neck, head, look: lookFrame, feet, arms };
};

// ------------------------------------------------------------------ drawing

const HEIGHT = `
float h1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
/** Give a material fine relief that is fixed to the piece itself: woven cloth, or leather. `paint` may change its colour by place (GLSL, vRest in metres). */
const textured = (m, { folds = .004, weave = .00003, size = 2600, attribute = 'position', paint = '' } = {}) => {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${attribute === 'position' ? '' : `attribute vec3 ${attribute};`} varying vec3 vRest;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest=${attribute};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; ${HEIGHT}
      float relief(vec3 p,float fine){ float a=n3(p*vec3(9.,15.,9.)), b=n3(p*vec3(26.,34.,26.)+a*3.); return ${folds.toFixed(5)}*(a*.7+abs(b-.5)*.75)+fine*${weave.toFixed(6)}*(sin(p.x*${size}.)*sin(p.y*${size}.)+sin(p.z*${size}.)*sin(p.y*${size}.+1.)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 dx=dFdx(vRest), dy=dFdy(vRest), px=dFdx(-vViewPosition), py=dFdy(-vViewPosition); float fine=1.-smoothstep(.0006,.0016,length(dx)+length(dy)), h=relief(vRest,fine), hx=relief(vRest+dx,fine)-h, hy=relief(vRest+dy,fine)-h;
        vec3 r1=cross(py,normal), r2=cross(normal,px); float d=dot(px,r1); normal=normalize(abs(d)*normal-sign(d)*(hx*r1+hy*r2)*faceDirection); }`);
  };
  m.customProgramCacheKey = () => JSON.stringify([folds, weave, size, attribute, paint]);
  return m;
};
const cloth = (color, more, rough = .72) => textured(new THREE.MeshPhysicalMaterial({ color, roughness: rough, sheen: .35, sheenRoughness: .45, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35), side: THREE.DoubleSide }), more);
const FINISH = {
  jacket_main: { cloth: { folds: .005 } }, jacket_accent: { cloth: { folds: .005 } }, jacket_trim: { cloth: { folds: .001 } }, jacket_lining: { cloth: { folds: .002 } },
  helmet_shell: { clearcoat: .7, clearcoatRoughness: .18 }, goggle_lens: { clearcoat: 1, clearcoatRoughness: .03, iridescence: .8, iridescenceIOR: 1.8 }, goggle_strap: { cloth: { folds: 0 } },
  boot_shell: { clearcoat: .5, clearcoatRoughness: .25 }, boot_cuff: { clearcoat: .5, clearcoatRoughness: .25 }, binding_housing: { clearcoat: .3 },
  TopSheet_SL: { clearcoat: .25, clearcoatRoughness: .3, specularIntensity: .5, paint: `{ float z=vRest.z, w=smoothstep(.0,.004,abs(z+vRest.x*2.2-.44)-.05)*smoothstep(.0,.004,abs(z+vRest.x*2.2+.46)-.035); float tip=smoothstep(.62,.624,z+abs(vRest.x)*1.5); vec3 c=diffuseColor.rgb; c=mix(vec3(.86,.87,.88),c,w); c=mix(c,vec3(.012,.014,.02),tip); c=mix(c,vec3(.012,.014,.02),1.-smoothstep(.0,.004,abs(abs(z+vRest.x*2.2-.44)-.066)-.006)); diffuseColor.rgb=c; }` },
};

// broken grey shapes on the trousers
const CAMO = '{ vec3 q=vRest*vec3(17.,11.,17.); float a=n3(q+n3(q*2.3)*1.4), b=n3(q*1.4+19.+n3(q*3.1)*1.1); vec3 c=vec3(.085,.095,.115); c=mix(c,vec3(.21,.225,.25),smoothstep(.50,.53,a)); c=mix(c,vec3(.024,.027,.034),smoothstep(.56,.59,b)); c=mix(c,vec3(.36,.375,.40),smoothstep(.70,.73,a)); diffuseColor.rgb*=c; }';

/** A soft tube through rings of [point, radius across, radius deep]; rebuilt every frame. */
class Tube {
  constructor(rings, material, sides = 18, long = .9) {
    this.rings = rings; this.sides = sides;
    const g = this.geometry = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings * sides * 3), 3));
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // a fixed place on the cloth for every point, and the loose folds that sit there
    const rest = new Float32Array(rings * sides * 3), seed = rings; this.fold = new Float32Array(rings * sides);
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = j / sides * 2 * PI, n = i * sides + j; rest.set([cos(a) * .09, i / (rings - 1) * long, sin(a) * .09], n * 3);
      this.fold[n] = .55 * sin(i * .62 + 1.9 * sin(a + seed)) + .35 * sin(3 * a + i * .23) * sin(i * .31 + 2) + .25 * sin(i * 1.3 - 2.3 * cos(a));
    }
    g.setAttribute('rest', new THREE.BufferAttribute(rest, 3));
  }
  set(rings, side) {
    const pos = this.geometry.attributes.position, d = V(), a = V(), b = V();
    rings.forEach(([p, across, deep, loose = 0], i) => {
      d.copy(rings[min(i + 1, rings.length - 1)][0]).sub(rings[max(i - 1, 0)][0]).normalize();
      a.copy(side).addScaledVector(d, -side.dot(d)).normalize(); b.crossVectors(d, a);
      for (let j = 0; j < this.sides; j++) {
        const t = j / this.sides * 2 * PI, f = loose * this.fold[i * this.sides + j], c = cos(t) * (across + f), s = sin(t) * (deep + f);
        pos.setXYZ(i * this.sides + j, p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s);
      }
    });
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

const curve = (a, m, b, t) => a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(m, 2 * t * (1 - t)).addScaledVector(b, t * t);

const paint = (root, colours) => root.traverse(o => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
  const old = o.material, f = FINISH[old.name] || {}, side = f.cloth ? THREE.DoubleSide : old.side;
  if (f.cloth) o.material = cloth(old.color, f.cloth); else { const { cloth: _, paint, ...more } = f; o.material = new THREE.MeshPhysicalMaterial({ color: old.color, roughness: old.roughness, metalness: old.metalness, side, ...more }); if (paint) textured(o.material, { folds: 0, weave: 0, paint }); }
  o.material.name = old.name;
  const c = colours[o.material.name];
  if (c === undefined) return;
  const [colour, rough, metal] = [].concat(c);
  o.material.color.set(colour);
  if (rough !== undefined) o.material.roughness = rough;
  if (metal !== undefined) o.material.metalness = metal;
});

const DARK = '#1b2230', STEEL = ['#c9ced6', .3, .9];
const KIT = {
  jacket_main: ['#b9730a', .78], jacket_accent: ['#a26206', .78], jacket_trim: [DARK, .7], jacket_lining: ['#6b430a', .9],
  helmet_shell: ['#1f6b3c', .4], helmet_trim: ['#174f2d', .5], helmet_vent: '#2a3140', helmet_pad: '#39414f', helmet_strap: DARK,
  goggle_frame: DARK, goggle_lens: ['#c8641a', .06, .9], goggle_strap: '#11161f',
  boot_shell: ['#23272e', .4], boot_cuff: ['#c9c51c', .4], boot_sole: DARK, boot_buckle: STEEL, boot_strap: DARK, boot_liner: '#2a3140', boot_tongue: '#2a3140',
  binding_plate: '#2a3140', binding_housing: ['#20283a', .5], binding_metal: STEEL, binding_brake: DARK, binding_accent: '#c8102e',
  pole_grip: DARK, pole_shaft: ['#aeb7c4', .35, .7], pole_basket: '#c8102e', pole_tip: STEEL,
  TopSheet_SL: ['#173a7a', .5], Base: [DARK, .35], Edge: STEEL, Sidewall: '#20283a',
};
export const WRONG = { jacket_main: '#c40d1c', jacket_accent: '#8f0a16', jacket_lining: '#6d1510' };

export class Skier {
  static async load(base) { return new Skier(await load(base, PARTS)); }

  constructor(kit) {
    const g = this.group = new THREE.Group(), clone = key => { const o = kit[key].clone(true); paint(o, KIT); return o; };
    const rigid = key => {   // drop the export's axis turn: x forward, y up, z right
      const holder = new THREE.Group(); holder.add(...clone(key).children[0].children.slice()); holder.matrixAutoUpdate = false; g.add(holder); return holder;
    };
    this.boots = ['bootL', 'bootR'].map(rigid);
    this.cuffs = this.boots.map(b => { let c; b.traverse(o => { if (/_cuff$/.test(o.name)) c = o }); return c; });
    this.bindings = [rigid('binding'), rigid('binding')];
    this.poles = [rigid('pole'), rigid('pole')];
    this.helmet = rigid('helmet'); this.goggles = rigid('goggles');

    // skinned parts: draw them with bones we place by hand
    const skinned = (key, copies) => {
      const source = kit[key]; paint(source, KIT); source.updateMatrixWorld(true);
      return Array.from({ length: copies }, () => {
        const bones = {}, meshes = [];
        source.traverse(o => { if (o.isSkinnedMesh) meshes.push(o) });
        const rest = meshes[0].skeleton;
        const list = rest.bones.map((b, i) => {
          const copy = new THREE.Bone(); copy.name = b.name; copy.matrixAutoUpdate = copy.matrixWorldAutoUpdate = false;
          copy.rest = rest.boneInverses[i].clone().invert(); copy.matrixWorld.copy(copy.rest); bones[b.name] = copy; return copy;
        });
        const skeleton = new THREE.Skeleton(list, rest.boneInverses.map(m => m.clone()));
        const drawn = meshes.map(m => {
          const c = new THREE.SkinnedMesh(m.geometry, m.material); c.bindMode = 'detached'; c.bind(skeleton, new THREE.Matrix4());
          c.castShadow = c.receiveShadow = true; c.frustumCulled = false; g.add(c); return c;
        });
        return { bones, list, meshes: drawn };
      });
    };
    this.skis = skinned('ski', 2);
    [this.jacket] = skinned('jacket', 1);

    const trousers = cloth('#ffffff', { folds: .0022, attribute: 'rest', paint: CAMO + '{ float q=vRest.y/.9, s=atan(vRest.z,vRest.x); diffuseColor.rgb*=mix(1.,.55,smoothstep(.885,.89,q)); diffuseColor.rgb*=1.-.45*(1.-smoothstep(.02,.05,abs(abs(s)-.02))); }' });
    const skinTone = textured(new THREE.MeshPhysicalMaterial({ color: '#c08663', roughness: .55, sheen: .3, sheenColor: new THREE.Color('#d8765a') }), { folds: .0002, weave: 0 }), buff = cloth('#141b2b', { folds: .003, attribute: 'rest' }, .9), chinCloth = cloth('#141b2b', { folds: .0 }, .9);
    const glove = cloth('#1c2027', { folds: .0012, weave: .00003 }, .6), gauntlet = cloth('#1c2027', { folds: .002, attribute: 'rest' }, .7);
    this.legs = [0, 1].map(() => new Tube(64, trousers, 36)); this.seat = new Tube(9, cloth('#ffffff', { folds: .003, attribute: 'rest', paint: CAMO }), 32, .3);
    this.scarf = new Tube(6, buff);
    g.add(...this.legs.map(l => l.mesh), this.seat.mesh, this.scarf.mesh);
    const ball = (sx, sy, sz, m) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); o.scale.set(sx, sy, sz); o.castShadow = true; return o; };
    this.face = new THREE.Group(); const face = ball(.093, .108, .074, skinTone); face.position.set(.008, .018, 0);
    const chin = ball(.085, .06, .067, chinCloth); chin.position.set(.018, -.055, 0);
    this.face.add(face, chin); this.face.matrixAutoUpdate = false; g.add(this.face);
    this.gloves = [0, 1].map(() => {
      // a hand closed round the grip: x along the forearm, y up the pole
      const h = new THREE.Group(), fist = ball(.043, .046, .031, glove), thumb = new THREE.Mesh(new THREE.TorusGeometry(.027, .0125, 10, 14, PI * 1.05).rotateX(PI / 2), glove);
      fist.position.set(-.022, .002, 0); thumb.position.set(.004, .044, 0); thumb.rotation.set(.25, .6, .1); thumb.castShadow = true;
      for (let n = 0; n < 4; n++) { const finger = new THREE.Mesh(new THREE.TorusGeometry(.0275, .0128 - .0008 * abs(n - 1.3), 10, 18, PI * 1.55).rotateX(PI / 2), glove); finger.position.set(.004, .023 - n * .0215, 0); finger.rotation.y = -2.4; finger.castShadow = true; h.add(finger); }
      h.add(fist, thumb); h.matrixAutoUpdate = false; g.add(h); return h;
    });
    // backpack: x forward, y up the back
    const pack = cloth('#2b3957', { folds: .004 }, .8), trim = cloth('#0f141d', { folds: .001 }, .8), soft = (x, y, z, w, h, d, m, r = .035) => { const o = new THREE.Mesh(new RoundedBoxGeometry(d, h, w, 5, r), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
    this.pack = new THREE.Group(); this.pack.matrixAutoUpdate = false; g.add(this.pack);
    this.pack.add(soft(0, 0, 0, .26, .41, .14, pack, .065), soft(-.05, -.06, 0, .20, .21, .10, pack, .05), soft(-.098, .0, 0, .14, .008, .010, trim, .004), soft(-.035, .13, 0, .22, .13, .12, pack, .055), ...[-.085, .085].map(z => soft(-.05, -.02, z, .018, .36, .10, trim, .008)));
    this.straps = [0, 1].map(() => { const t = new Tube(14, trim, 8, .5); g.add(t.mesh); return t; });
    this.cuffsGlove = [0, 1].map(() => { const t = new Tube(4, gauntlet, 18, .12); g.add(t.mesh); return t; });
    this.colours = { right: KIT, wrong: { ...KIT, ...WRONG } };
  }

  wear(wrong) {
    for (const m of this.jacket.meshes) { const c = this.colours[wrong ? 'wrong' : 'right'][m.material.name]; if (c) m.material.color.set([].concat(c)[0]); }
  }

  /** Move every part to a solved pose. */
  pose(k) {
    const put = (o, m) => { o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; };
    // bind space of skinned parts: z forward, y up, -x right
    const bind = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)), unbind = bind.clone().invert();
    const moved = (bone, target, restPoint, turned) => bone.matrixWorld.copy(target).multiply(new THREE.Matrix4().makeTranslation(-restPoint[0], -restPoint[1], -restPoint[2])).multiply(turned || unbind).multiply(bone.rest);

    k.feet.forEach((foot, i) => {
      const { ski, base, shin } = foot;
      put(this.boots[i], matrix(at(base, ski, 0, SOLE, 0), ski));
      put(this.bindings[i], matrix(at(base, ski, 0, .017, 0), ski));
      const lean = atan2(shin.dot(ski.f), shin.dot(ski.u));
      this.cuffs[i].rotation.z = -clamp(lean - rad(15), -.22, .3);
      const bend = k.p.flex * min(1, abs(foot.edge) / 45) * (k.p.lift[i] > .02 ? 0 : 1);
      for (const bone of this.skis[i].list) {
        const e = bone.rest.elements, x = e[14], a = bend * x, o = at(base, ski, x * (1 - a * a / 6), bend * x * x / 2, 0);
        moved(bone, matrix(o, turn(ski, ski.r, a)), [x, 0, 0]);
      }
      // trousers: thigh and shin joined by a rounded knee, over the boot cuff
      const hem = foot.ankle.clone().addScaledVector(shin, .1), rings = [], { hip, knee } = foot;
      const k1 = knee.clone().lerp(hip, .22), k2 = knee.clone().lerp(hem, .3), n = 64, bent = 1 - max(0, hip.clone().sub(knee).normalize().dot(knee.clone().sub(hem).normalize()));
      for (let j = 0; j < n; j++) {
        const t = j / (n - 1), loose = .0032 + (.0045 + .006 * bent) * Math.exp(-(((t - .53) / .10) ** 2)) + .0055 * Math.exp(-(((t - .97) / .07) ** 2)) + .003 * Math.exp(-(((t - .06) / .1) ** 2));
        if (t < .4) rings.push([hip.clone().lerp(k1, t / .4), .094 - .014 * t / .4, .102 - .016 * t / .4, loose]);
        else if (t < .62) rings.push([curve(k1, knee.clone().addScaledVector(knee.clone().sub(hip.clone().lerp(hem, .5)).normalize(), .02), k2, (t - .4) / .22), .080, .086, loose]);
        else { const q = (t - .62) / .38; rings.push([k2.clone().lerp(hem, q), .080 + .010 * q, .086 + .016 * q, loose]); }
      }
      this.legs[i].set(rings, ski.r);
    });
    const seat = [], P = k.pelvis;
    [[-.1, .1, .1], [-.075, .145, .125], [-.03, .165, .135], [.02, .17, .13], [.07, .163, .12], [.12, .155, .115], [.17, .15, .11], [.2, .148, .108], [.22, .147, .107]].forEach(([y, a, d]) =>
      seat.push([y < .06 ? at(k.pelvisAt, P, -.012, y, 0) : at(k.waist, k.torso, -.01, y - .06, 0), a, d]));
    this.seat.set(seat, P.r);

    // jacket: the spine bone starts at the hips, the arms hang from it
    const T = k.torso, scale = 1, spineAt = at(k.waist, T, 0, -.03, 0);
    const spine = matrix(spineAt, T);
    moved(this.jacket.bones.spine, spine, [0, .954, 0]);
    moved(this.jacket.bones.neck, spine, [0, .954, 0]);
    put(this.pack, matrix(at(k.waist, T, -.215, .25, 0), T));
    this.straps.forEach((strap, i) => { const z = i ? 1 : -1; strap.set([[-.15, .40, .08], [-.10, .475, .085], [-.03, .505, .092], [.04, .49, .10], [.10, .44, .11], [.145, .37, .118], [.165, .29, .125], [.16, .21, .135], [.13, .14, .15], [.08, .10, .165], [.02, .08, .172], [-.05, .07, .165], [-.12, .07, .14], [-.18, .08, .10]].map(([x, y, w]) => [at(k.waist, T, x, y, z * w), .02, .006]), T.r); });
    k.arms.forEach((arm, i) => {
      const side = i ? 1 : -1, n = i ? 'r' : 'l';
      // rest arm: 25 degrees out from straight down
      const out = V(0, -cos(rad(25)), side * sin(rad(25))), restShoulder = [0, .954 + .441, side * .18];
      const swing = (from, to, o, restPoint) => {
        const d = to.clone().sub(from).normalize();
        const local = V(d.dot(T.f), d.dot(T.u), d.dot(T.r)), q = new THREE.Quaternion().setFromUnitVectors(out, local);
        return matrix(o, T).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
      };
      moved(this.jacket.bones[`upperarm_${n}`], swing(arm.shoulder, arm.elbow, arm.shoulder), restShoulder);
      const restElbow = [0, restShoulder[1] + out.y * .32, restShoulder[2] + out.z * .32];
      moved(this.jacket.bones[`forearm_${n}`], swing(arm.elbow, arm.hand, arm.elbow), restElbow);
      const reach = arm.hand.clone().sub(arm.elbow).normalize(), palm = frame(reach, arm.dir.clone().multiplyScalar(-1));
      put(this.gloves[i], matrix(arm.hand, palm));
      this.cuffsGlove[i].set([[-.12, .05], [-.085, .053], [-.05, .046], [-.01, .04]].map(([x, r]) => [arm.hand.clone().addScaledVector(reach, x), r, r]), palm.r);
      const y = arm.dir.clone().multiplyScalar(-1), pole = frame(reach.clone().addScaledVector(y, -reach.dot(y)), y);
      put(this.poles[i], matrix(arm.hand, pole));
    });
    const H = matrix(k.head, k.look); put(this.helmet, H); put(this.goggles, H); put(this.face, H);
    const chin = at(k.head, k.look, .012, -.06, 0), low = at(k.waist, T, .005, SPINE - .02, 0);
    this.scarf.set([0, .2, .4, .6, .8, 1].map(t => [low.clone().lerp(chin, t), .062 + .012 * abs(t - .5), .066 + .012 * abs(t - .5)]), k.look.r);
  }
}
