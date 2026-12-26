// What surrounds the skier: sky and sun, the snow surface, cut tracks, spray, firs, and the rule that keeps the camera above the snow.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { rad } from './skier.js';
import { PIPE, jumpHeight, smooth } from './motions.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { sin, cos, tan, abs, min, max, floor, ceil, round, hypot, PI } = Math;
const SUN = [rad(19), rad(62)];   // height, and turn from +x towards downhill: the pictures in site/scene/ are lit from here too
const HAZE = '#b4cbe6';
const OPEN = .25;   // the skyline leans with the slope by only this much, so the peaks and the sun stand clear above the run
const sunWay = slope => V(cos(SUN[0]) * cos(SUN[1]), sin(SUN[0]), cos(SUN[0]) * sin(SUN[1])).applyAxisAngle(V(1, 0, 0), -slope * OPEN);
const hash = n => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };

const NOISE = `
float hash1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float soft(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash1(i),hash1(i+vec2(1,0)),f.x),mix(hash1(i+vec2(0,1)),hash1(i+vec2(1,1)),f.x),f.y); }`;

// ------------------------------------------------------------------ light

/** Light the scene. `slope` tilts the sky, because the scene's y axis stands on the hill, not on level ground. */
export const light = async (scene, renderer, assets, slope, indoors) => {
  const [sky, map] = await Promise.all([indoors ? null : new THREE.TextureLoader().loadAsync(`${assets}sky.webp`), new HDRLoader().loadAsync(`${assets}light.hdr`)]);
  map.mapping = THREE.EquirectangularReflectionMapping;
  const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromEquirectangular(map).texture; map.dispose(); maker.dispose();
  scene.environmentRotation.set(-slope * OPEN, 0, 0); scene.environmentIntensity = indoors ? 1 : .60;
  const way = sunWay(slope);
  const sun = new THREE.DirectionalLight('#fff0dc', indoors ? 2.6 : 6.0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, indoors ? { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 1, far: 20 } : { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 30 });
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .012; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
  let dome;
  if (sky) {
    sky.colorSpace = THREE.SRGBColorSpace; sky.wrapS = THREE.RepeatWrapping; sky.anisotropy = 4; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
    dome = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { sky: { value: sky } },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D sky; varying vec3 d; void main(){ vec3 n=normalize(d); float a=atan(n.z,n.x)/6.2831853+.5, e=asin(clamp(n.y,-1.,1.))*57.29578;
        gl_FragColor=vec4(textureLod(sky,vec2(a,clamp((e+40.)/130.,.002,.998)),0.).rgb,1.); gl_FragColor=linearToOutputTexel(gl_FragColor); }`,
    }));
    dome.rotation.x = -slope * OPEN; dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
    scene.fog = new THREE.Fog(HAZE, 35, 420);
  }
  return { sun, way, aim(target) { sun.target.position.copy(target); sun.position.copy(target).addScaledVector(way, 14); if (dome) dome.position.copy(target); } };
};

// ------------------------------------------------------------------ snow

/** Turn a standard material into snow: grooming ridges, crumbs, soft unevenness and glitter, all fixed to the hill. */
const snowy = (material, grain, { groomed = 0, wide = 0, crumbs = .5, glitter = 1, wall = false } = {}) => {
  material.onBeforeCompile = s => {
    s.uniforms.grain = { value: grain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHill;').replace('#include <project_vertex>', '#include <project_vertex>\nvHill=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vHill; uniform sampler2D grain; ${NOISE}
vec2 onSnow(){ return ${wall ? 'vec2(vHill.x+sign(vHill.x)*vHill.y,vHill.z)' : 'vHill.xz'}; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q=onSnow(); float big=soft(q*.16)*.6+soft(q*.7+7.)*.4; diffuseColor.rgb*=mix(vec3(.93,.95,.98),vec3(1.),big); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 q=onSnow(); float away=length(vViewPosition);
  float run=${groomed ? `1.-smoothstep(${(wide + 4.5).toFixed(1)},${(wide + 6).toFixed(1)},abs(q.x)+soft(q*vec2(.0,.35))*1.2)` : '0.'};
  vec2 a=texture2D(grain,q*.83).xy*2.-1., b=texture2D(grain,mat2(.8,.6,-.6,.8)*q*.27).xy*2.-1.;
  vec2 n=(a*${crumbs.toFixed(2)}+b*${(crumbs * 1.3).toFixed(2)})*mix(1.5,.62,run);
  n+=(vec2(soft(q*.9+3.),soft(q*.9+31.))-.5)*mix(.34,.05,run);
  float x=q.x+(soft(vec2(q.x*.3,q.y*.8))-.5)*.02, p=.038, f=fwidth(x)/p;                       // grooming ridges run straight down the hill
  float ridge=sin(6.2831853*x/p); n.x+=run*${groomed.toFixed(2)}*ridge*(1.-smoothstep(.28,.6,f))*(.35+.9*soft(q*vec2(2.1,.6)));
  float pass=abs(fract(q.x/5.2+.5)-.5)*5.2; n.x+=run*.2*smoothstep(.09,.0,pass)*sign(fract(q.x/5.2+.5)-.5);
  normal=normalize(normal+(viewMatrix*vec4(n.x,0.,n.y,0.)).xyz); }`)
      .replace('#include <opaque_fragment>', `
{ vec2 q=onSnow(); float w=max(fwidth(q.x),fwidth(q.y)), cell=max(.006,exp2(ceil(log2(w*1.7)))); vec2 c=floor(q/cell); float r=hash1(c), r2=hash1(c+91.7), r3=hash1(c+17.3);
  vec3 facet=normalize(normal+(viewMatrix*vec4((r-.5)*1.5,0.,(r2-.5)*1.5,0.)).xyz);
  #if NUM_DIR_LIGHTS > 0
  float g=pow(max(dot(facet,normalize(directionalLights[0].direction+normalize(vViewPosition))),0.),260.)*step(.80,r3);
  outgoingLight+=directLight.color*g*${glitter.toFixed(2)}*smoothstep(16.,3.,length(vViewPosition))*step(.05,reflectedLight.directDiffuse.g);
  #endif
}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => JSON.stringify([groomed, wide, crumbs, glitter, wall]);
  return material;
};

const uneven = (x, z) => sin(x * 1.7 + z * .6) * .5 + sin(z * 2.3 - x * .9) * .3 + sin(x * 4.1 + z * 3.7) * .2;
const heights = g => ({
  bumps: (x, z) => g.size * (.5 - .5 * cos(4 * PI * z / g.length)) * (.72 + .28 * cos(x * 2.1)),
  powder: (x, z) => .05 * uneven(x, z), jump: (x, z) => jumpHeight(z) * smooth(3.4, 2.2, abs(x)),
  pipe: x => { const w = PIPE.radius * sin(rad(78)); const a = min(abs(x), w); const top = PIPE.radius * (1 - cos(rad(78))); return abs(x) > w ? top + min(abs(x) - w, 9) * .02 : PIPE.radius - Math.sqrt(PIPE.radius ** 2 - a * a); },
}[g.kind] || (() => 0));

export class Snow {
  constructor(ground, ice, grain, wild) {
    const pipe = ground.kind === 'pipe', fine = ['bumps', 'jump', 'powder'].includes(ground.kind);
    this.ground = ground; this.h = heights(ground); this.step = fine ? ground.length || 1 : 2;
    const groomed = !wild && ['piste', 'box', 'rail', 'jump'].includes(ground.kind) ? (ice ? .08 : .30) : 0;
    const look = { groomed, wide: ground.wide || 2, crumbs: ice ? .1 : groomed ? .46 : .6, glitter: ice ? .3 : 1.6, wall: pipe };
    const material = extra => snowy(new THREE.MeshPhysicalMaterial({ color: ice ? '#b9d3ea' : '#dfe8f7', roughness: ice ? .16 : .82, specularIntensity: ice ? 1 : .35, clearcoat: ice ? .6 : 0, clearcoatRoughness: .12, ...extra }), grain, look);
    this.group = new THREE.Group();
    const patch = (w, l, nx, nz, m) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l, nx, nz).rotateX(-PI / 2), m); mesh.receiveShadow = true; this.group.add(mesh); return mesh; };
    if (pipe) {
      const p = patch(2, 900, 220, 1, material()).geometry; const a = p.attributes.position;
      for (let i = 0; i < a.count; i++) { const u = a.getX(i), x = abs(u) < .8 ? u / .8 * 5.2 : Math.sign(u) * (5.2 + ((abs(u) - .8) / .2) ** 3 * 400); a.setX(i, x); a.setY(i, this.h(x)); }
      p.computeVertexNormals();
    } else if (fine) {
      const w = 44, l = 96, p = patch(w, l, 150, 420, material()).geometry, a = p.attributes.position;
      for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i); a.setY(i, this.h(x, z) * smooth(w / 2, w / 2 - 6, abs(x)) * smooth(l / 2, l / 2 - 8, abs(z)) + .001); }
      p.computeVertexNormals(); patch(900, 900, 1, 1, material({ polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 })).position.y = -.004;
    } else patch(900, 900, 1, 1, material());
  }
  // move in whole repeats, so the snow stays still under the skier
  follow(z) { this.group.position.z = round(z / this.step) * this.step; }
}

/** Swing the camera up until nothing of the hill is between it and the skier. */
export const stayAbove = (camera, target, height, margin = .3) => {
  const o = camera.position.clone().sub(target), r = o.length(), flat = hypot(o.x, o.z) || 1e-6, dx = o.x / flat, dz = o.z / flat, first = Math.asin(max(-1, min(1, o.y / r)));
  const clear = a => { for (const s of [1, .92, .8, .65, .5, .35]) { const d = r * s * cos(a); if (target.y + r * s * sin(a) < height(target.x + dx * d, target.z + dz * d) + margin * s) return false; } return true; };
  let a = first; if (clear(a)) return;
  while (a < 1.5 && !clear(a)) a += .02;
  for (let low = a - .02, i = 0; i < 6; i++) { const m = (low + a) / 2; clear(m) ? a = m : low = m; }
  camera.position.set(target.x + dx * r * cos(a), target.y + r * sin(a), target.z + dz * r * cos(a)); camera.lookAt(target);
};

// ------------------------------------------------------------------ where the skis have been

const STEP = .035;
/** The last few seconds of each ski: place, speed, how far it slid sideways, whether it was off the snow. Newest first. */
export const trail = (motion, t, snow, count = 150) => {
  const first = floor(t / STEP), start = motion.ground.still ? floor(t / motion.period) * motion.period : -Infinity;
  const at = when => {
    const pose = { yaw: 0, ...motion.pose(max(start, when)) }, across = V(-cos(rad(pose.yaw)), 0, sin(rad(pose.yaw)));
    return [0, 1].map(i => {
      const side = i ? 1 : -1, yaw = rad(pose.yaw + (pose.skiYaw?.[i] || 0) + side * (pose.wedge || 0)), o = pose.at.clone().addScaledVector(across, side * (pose.width ?? .24) / 2), h = snow.h(o.x, o.z);
      const up = (pose.lift?.[i] || 0) > .004 || o.y > h + .12; o.y = h; return { o, up, yaw, lean: (pose.lean || 0) + (pose.roll?.[i] || 0) };
    });
  };
  const list = [{ key: first + 1, age: 0, skis: at(t) }];
  for (let j = 0; j < count - 1; j++) list.push({ key: first - j, age: t - (first - j) * STEP, skis: at((first - j) * STEP) });
  for (let j = 0; j < list.length; j++) for (let i = 0; i < 2; i++) {
    const [a, b] = j < list.length - 1 && list[j].age !== list[j + 1].age ? [list[j + 1], list[j]] : [list[j], list[j - 1] || list[j]], dt = max(1e-4, a.age - b.age);
    const s = list[j].skis[i], v = b.skis[i].o.clone().sub(a.skis[i].o).divideScalar(dt); v.y = 0; s.v = v; s.speed = v.length(); s.moving = s.speed > .06 && s.speed < 40;
    const f = V(sin(s.yaw), 0, cos(s.yaw)), slide = v.clone().addScaledVector(f, -v.dot(f)); s.slide = slide; s.skid = s.moving ? min(1, slide.length() / s.speed) : 0;
  }
  return list;
};

/** Grooves pressed into the snow. Each is a strip with the slopes of a real cut: raised lip, wall, floor, wall, lip. */
export class Tracks {
  constructor(grain, count = 150) {
    this.count = count; this.cut = [-1.9, -1.35, -1.02, -.72, 0, .72, 1.02, 1.35, 1.9]; const n = this.cut.length;
    this.tilt = [0, -.55, .15, .95, .0, -.95, -.15, .55, 0]; this.dark = [1, 1.0, .97, .80, .82, .80, .97, 1.0, 1]; this.show = [0, .9, 1, 1, 1, 1, 1, .9, 0];
    const material = snowy(new THREE.MeshStandardMaterial({ color: '#f1f5fb', roughness: .75, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 }), grain, { crumbs: .62, glitter: .8 });
    this.lines = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), index = [];
      for (const [k, size] of [['position', 3], ['normal', 3], ['color', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(count * n * size), size).setUsage(THREE.DynamicDrawUsage));
      for (let i = 0; i < count - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
      g.setIndex(index); const m = new THREE.Mesh(g, material); material.side = THREE.DoubleSide; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; return m;
    });
  }
  set(list, snow, deep) {
    const n = this.cut.length, across = V(), last = V();
    this.lines.forEach((line, i) => {
      const { position: p, normal: q, color: c } = line.geometry.attributes; last.set(1, 0, 0);
      list.forEach(({ age, skis }, j) => {
        const s = skis[i]; if (s.moving) last.set(s.v.z, 0, -s.v.x).normalize(); across.copy(last);
        const on = s.up || !s.moving ? 0 : 1, half = deep ? .11 + s.skid * .3 : .026 + s.skid * .60, sharp = deep ? 1.25 : 1 - .45 * s.skid, fade = on * min(1, max(0, (this.count * STEP - age) / 1.2));
        for (let k = 0; k < n; k++) {
          const w = abs(this.cut[k]) > 1 ? Math.sign(this.cut[k]) * (half + (abs(this.cut[k]) - 1) * min(half, .09) * (deep ? 1.6 : 1)) : this.cut[k] * half, x = s.o.x + across.x * w, z = s.o.z + across.z * w, v = j * n + k, m = this.tilt[k] * sharp;
          p.setXYZ(v, x, snow.h(x, z) + .006, z); const l = hypot(m, 1); q.setXYZ(v, across.x * m / l, 1 / l, across.z * m / l);
          const d = 1 - (1 - this.dark[k]) * (deep ? 1.5 : 1.15 - .5 * s.skid); c.setXYZW(v, d * (1 - (1 - d) * .55), d, min(1, d + (1 - d) * .45), this.show[k] * fade);
        }
      });
      p.needsUpdate = q.needsUpdate = c.needsUpdate = true;
    });
  }
}

/** Snow thrown up by the skis. Every grain follows from the moment it left the ski, so the slider can move it back and forth. */
export class Spray {
  constructor(slope) {
    this.each = 26; this.steps = 30; const n = this.each * this.steps * 2; this.down = V(0, -cos(slope), sin(slope)).multiplyScalar(9.8);
    const g = this.geometry = new THREE.BufferGeometry();
    for (const [k, size] of [['position', 3], ['look', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, uniforms: { tall: { value: 600 } },
      vertexShader: 'attribute vec3 look; varying vec2 v; uniform float tall; void main(){ v=look.yz; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(180.,look.x*tall*projectionMatrix[1][1]/max(.2,-p.z)); if(look.y<=0.) gl_Position=vec4(2.,2.,2.,1.); }',
      fragmentShader: `varying vec2 v; ${NOISE} void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float puff=v.y<0.?1.:smoothstep(.42,1.05,soft(q*2.4+v.y*50.)*.6+soft(q*6.+v.y*90.)*.4+.38*(1.-r)); float a=v.x*(1.-r)*(v.y<0.?1.6:puff);
        gl_FragColor=vec4(mix(vec3(.80,.87,.96),vec3(.985,.99,1.),clamp(.75-q.y*.35+q.x*.2,0.,1.)),min(a,1.)*(v.y<0.?1.:.8)); gl_FragColor.rgb=pow(gl_FragColor.rgb*.93,vec3(2.2)); gl_FragColor=linearToOutputTexel(gl_FragColor); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  set(list, snow, deep) {
    const { position: p, look: l } = this.geometry.attributes, throwing = V(), o = V(); let k = 0;
    for (let j = 1; j <= this.steps; j++) for (let i = 0; i < 2; i++) {
      const { key, age, skis } = list[j], s = skis[i], out = s.slide.length(), edge = min(1, abs(s.lean) / 50) * (abs(s.lean) > 8 ? 1 : 0);
      const force = s.up || !s.moving ? 0 : min(1, out / 3.2 + edge * s.speed / 26 + (deep ? s.speed / 9 : 0));
      // sliding pushes the snow ahead of the ski; a clean edge flicks a little to the outside
      throwing.copy(s.slide).multiplyScalar(.85); if (s.moving) throwing.addScaledVector(V(s.v.z, 0, -s.v.x).normalize(), Math.sign(s.lean) * edge * 1.1);
      for (let e = 0; e < this.each; e++, k++) {
        const a = hash(key * 3.1 + e * 17.7 + i * 5.3), b = hash(key * 7.7 + e * 3.3 + i), c = hash(key * 1.9 + e * 9.1 + i * 2.7), grainy = e % 3 === 0, life = (grainy ? .42 : .5) + .5 * a;
        if (c > force * 1.15 || age > life) { l.setXYZ(k, 0, 0, 0); continue; }
        const along = (b - .5) * 1.5, drag = grainy ? 1 : (1 - Math.exp(-age * 3.2)) / 3.2 / max(age, .001);
        o.copy(s.o).add(V(sin(s.yaw) * along, .02, cos(s.yaw) * along));
        const lift = (.5 + 1.9 * a) * (.35 + .75 * force) * (deep ? .7 + 1.1 * b : 1);
        o.addScaledVector(throwing, age * drag * (.55 + .8 * c / max(.05, force))).addScaledVector(s.v, age * drag * .28); o.y += lift * age * drag;
        const wide = deep ? 2.4 : .9; o.x += (a - .5) * wide * age; o.z += (hash(key + e * 2.3) - .5) * wide * age; o.addScaledVector(this.down, age * age * .5 * (grainy ? .75 : .3));
        const ground = snow.h(o.x, o.z), fade = (grainy ? min(1, age / .04) : smooth(.05, .24, age)) * (1 - age / life);
        p.setXYZ(k, o.x, max(o.y, ground + .01), o.z);
        if (grainy) l.setXYZ(k, .009 + .016 * b, o.y < ground - .02 ? 0 : .9 * min(1, fade * 2), -1); else l.setXYZ(k, (.08 + .16 * a + age * .6) * (deep ? 1.25 : 1), fade * (deep ? .46 : .42), a + .01);
      }
    }
    p.needsUpdate = l.needsUpdate = true;
  }
}

/** Loose snow the wind carries: low drifts over the run, and ice crystals that spark when they stand before the sun. */
export class Drift {
  constructor(way) {
    const n = 420, seeds = Float32Array.from({ length: n * 4 }, (_, i) => hash(i * 1.37 + 4.1)), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, uniforms: { time: { value: 0 }, middle: { value: V() }, sun: { value: way }, tall: { value: 600 } },
      vertexShader: `attribute vec4 seed; uniform float time,tall; uniform vec3 middle,sun; varying vec3 look; void main(){ bool low=seed.w<.3; vec3 box=low?vec3(26.,1.,34.):vec3(15.,4.5,18.);
        vec3 p=seed.xyz*box+(low?vec3(-2.6,0.,1.1)*(.7+.6*seed.y):vec3(-.9,-.22,.35))*time+vec3(sin(time*(.7+seed.x)+seed.y*40.),.4*sin(time*.6+seed.z*30.),cos(time*.6+seed.x*20.))*.3;
        p=mod(p-middle+box*.5,box)-box*.5+middle; p.y=low?.05+.22*seed.y*seed.y:mod(seed.y*box.y-.22*time,box.y); vec3 e=abs(p-middle)/box*2.; float fade=1.-smoothstep(.7,1.,max(e.x,e.z));
        vec3 eye=cameraPosition-p; float away=length(eye), to=max(dot(-eye/away,sun),0.); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float size=(low?.55+.5*seed.x:.007+.009*seed.x)*tall*projectionMatrix[1][1]/max(.3,-v.z);
        float gust=smoothstep(.25,.9,sin(p.x*.35+time*1.1)*.5+.5); look=vec3(low?.10*gust:min(1.,size/2.)*(.16+1.1*pow(to,5.))*(.55+.45*sin(time*(3.+5.*seed.x)+seed.z*60.)),to,low?1.:0.); look.x*=fade*smoothstep(1.,2.6,away); gl_PointSize=low?min(size,220.):max(size,2.); }`,
      fragmentShader: 'varying vec3 look; void main(){ float r=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(mix(vec3(.86,.92,1.),vec3(1.,.96,.88),look.y),look.x*(1.-smoothstep(look.z>.5?0.:.4,1.,r))); gl_FragColor=linearToOutputTexel(gl_FragColor); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  set(t, middle) { const u = this.mesh.material.uniforms; u.time.value = t; u.middle.value.set(middle.x, 0, middle.z); }
}

// ------------------------------------------------------------------ the rocky hillside

/** Broken rock under snow on the skier's right. It repeats every `repeat` metres down the hill. */
export class Hillside {
  constructor(start, repeat, lift) {
    Object.assign(this, { start, repeat, lift, wide: 78, nx: 96, nz: round(repeat / .95) });
    const { nx, nz } = this, lattice = (i, j, f) => hash(i * 3.17 + ((j % f) + f) % f * 57.3 + f * 1.9);
    // even noise whose far edge meets its near edge
    const noise = (x, z, f) => { const u = x / repeat * f, v = z / repeat * f, i = floor(u), j = floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b); return (lattice(i, j, f) * (1 - p) + lattice(i + 1, j, f) * p) * (1 - q) + (lattice(i, j + 1, f) * (1 - p) + lattice(i + 1, j + 1, f) * p) * q; };
    this.x = Float32Array.from({ length: nx }, (_, i) => this.wide * (i / (nx - 1)) ** 1.35); this.y = new Float32Array(nx * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) {
      const x = this.x[i], z = j / nz * repeat, foot = max(0, x - 7 * noise(x * .2, z, 5)), rise = 27 * smooth(0, 58, foot) * (.55 + .8 * noise(x * .6 + 40, z, 4));
      let crag = 0, a = 1; for (const f of [9, 19, 41, 83]) { crag += a * (1 - abs(noise(x + f, z, f) * 2 - 1)) ** 1.5; a *= .5; }
      const h = rise + crag * 6 * smooth(1, 16, foot), shelf = 3.4, q = (h + 5 * noise(x + 7, z, 13) + 2.4 * noise(x, z, 31)) / shelf, step = (floor(q) + smooth(.18, .62, q - floor(q))) * shelf;   // ledges: a wall, then a shelf that holds snow
      this.y[j * nx + i] = h + (step - q * shelf) * .62 * smooth(2, 12, foot);
    }
  }
  h(x, z) {
    const u = -x - this.start; if (u <= 0) return this.lift; const { nx, nz, repeat } = this, i = min(nx - 2, floor((min(u, this.wide) / this.wide) ** (1 / 1.35) * (nx - 1))), v = ((z / repeat) % 1 + 1) % 1 * nz, j = min(nz - 1, floor(v)), a = min(1, max(0, (u - this.x[i]) / (this.x[i + 1] - this.x[i]))), b = v - j, y = this.y;
    return this.lift + (y[j * nx + i] * (1 - a) + y[j * nx + i + 1] * a) * (1 - b) + (y[(j + 1) * nx + i] * (1 - a) + y[(j + 1) * nx + i + 1] * a) * b;
  }
  steep(x, z) { return hypot(this.h(x + .8, z) - this.h(x - .8, z), this.h(x, z + .8) - this.h(x, z - .8)) / 1.6; }
  async build(assets, slope) {
    const loader = new THREE.TextureLoader(), [colour, relief] = await Promise.all(['rock.webp', 'rock-relief.webp'].map(n => loader.loadAsync(assets + n))), { nx, nz, repeat } = this;
    for (const t of [colour, relief]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } colour.colorSpace = THREE.SRGBColorSpace;
    const sun = sunWay(slope), n = nx * (nz + 1), p = new Float32Array(n * 3), q = new Float32Array(n * 3), lit = new Float32Array(n * 2), index = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = -this.start - this.x[i], z = j / nz * repeat, y = this.h(x, z), d = .45, dx = (this.h(x + d, z) - this.h(x - d, z)) / 2 / d, dz = (this.h(x, z + d) - this.h(x, z - d)) / 2 / d, l = hypot(dx, 1, dz);
      p.set([x, i ? y : this.lift - .05, z], k * 3); q.set([-dx / l, 1 / l, -dz / l], k * 3);
      let shade = 1, open = 0; for (const s of [.7, 1.4, 2.6, 4.4, 7, 11, 17]) shade = min(shade, max(0, 1 - (this.h(x + sun.x * s, z + sun.z * s) - y - sun.y * s) / (.25 + s * .06)));
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) open += max(0, this.h(x + ax * 1.6, z + az * 1.6) - y) / 1.6;
      lit.set([min(1, shade), 1 / (1 + open * .55)], k * 2);
      if (i < nx - 1 && j < nz) index.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
    const g = new THREE.BufferGeometry(); for (const [name, data, size] of [['position', p, 3], ['normal', q, 3], ['lit', lit, 2]]) g.setAttribute(name, new THREE.BufferAttribute(data, size)); g.setIndex(index);
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { rock: { value: colour }, relief: { value: relief }, up: { value: V(0, cos(slope), -sin(slope)) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lit; varying vec2 vLit; varying vec3 vHill,vFace;').replace('#include <project_vertex>', '#include <project_vertex>\nvHill=transformed; vFace=normal; vLit=lit;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vLit; varying vec3 vHill,vFace; uniform sampler2D rock,relief; uniform vec3 up; float bare; ${NOISE}
vec4 three(sampler2D t,vec3 w,float k){ return texture2D(t,vHill.zy*k)*w.x+texture2D(t,vHill.xz*k)*w.y+texture2D(t,vHill.xy*k)*w.z; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 face=normalize(vFace), w3=pow(abs(face),vec3(4.)); w3/=w3.x+w3.y+w3.z;
{ vec3 r=three(rock,w3,.19).rgb, r2=three(rock,w3,.047).rgb; float l=dot(r,vec3(.33)), patchy=soft(vHill.xz*.9)*.5+soft(vHill.zy*3.1)*.3+soft(vHill.xz*8.)*.2;
  bare=smoothstep(.0,.07,.745-dot(face,up)+(patchy-.5)*.50+(l-.12)*.35);
  vec3 stone=mix(vec3(l),r,.62)*(1.9+dot(r2,vec3(.33))*14.)*vec3(1.14,1.02,.90); diffuseColor.rgb=mix(vec3(.90,.93,.975),stone,bare)*mix(.55,1.,vLit.y); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 a=three(relief,w3,.19).xyz*2.-1., b=three(relief,w3,.047).xyz*2.-1.; vec2 d=(a.xy*1.1+b.xy*.9)*mix(.10,1.,bare); vec3 t=vec3(d.x*w3.y+d.x*w3.z,d.y*(w3.x+w3.z),d.x*w3.x+d.y*w3.y); normal=normalize(normal+(viewMatrix*vec4(t,0.)).xyz); }`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=vLit.x; reflectedLight.directSpecular*=vLit.x; reflectedLight.indirectDiffuse*=mix(.6,1.,vLit.y);');
    };
    const group = new THREE.Group(); for (let k = -2; k <= 2; k++) { const o = new THREE.Mesh(g, m); o.position.z = k * repeat; group.add(o); }
    group.userData.repeat = repeat; return group;
  }
}

// ------------------------------------------------------------------ firs

const TALL = 1.02, WIDE = .5;   // the pictures' frame, in tree heights
/** A wood of picture cards: each fir was drawn from eight sides, and shows the side that faces you. */
export const forest = async (assets, slope, places) => {
  const picture = await new THREE.TextureLoader().loadAsync(`${assets}firs.webp`); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 4;
  const up = V(0, cos(slope), -sin(slope)), ahead = V(0, sin(slope), cos(slope)), group = new THREE.Group();
  const cards = (geometry, material, list) => {
    const m = new THREE.InstancedBufferGeometry(); m.index = geometry.index; m.attributes = { ...geometry.attributes };
    m.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(p => [p.x, p.y || 0, p.z, p.size])), 4)); m.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(list.map(p => p.kind)), 1));
    m.instanceCount = list.length; const mesh = new THREE.Mesh(m, material); mesh.frustumCulled = false; group.add(mesh); return mesh;
  };
  const shared = { sun: { value: sunWay(slope) }, firs: { value: picture }, up: { value: up }, ahead: { value: ahead } }, sheet = 'vec2 spot(float k,vec2 u){ return vec2((mod(k,8.)+clamp(u.x,.01,.99))/8.,1.-(vKind+1.-clamp(u.y,.004,.996))/3.); }';
  const card = new THREE.PlaneGeometry(1, 1);
  const trees = cards(card, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, toneMapped: false,
    // keep the canvas solid where a needle covers only part of a pixel, or the page behind shines through
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared },
    vertexShader: `attribute vec4 place; attribute float kind; uniform vec3 up,ahead; varying vec3 vEye; varying vec2 vUv2; varying float vKind,vSide,vShade; 
${THREE.ShaderChunk.fog_pars_vertex}

      void main(){ vUv2=uv; vKind=kind; vec3 base=(modelMatrix*vec4(place.xyz,1.)).xyz; vec3 v=cameraPosition-base; v-=up*dot(v,up); v=normalize(v);
      vSide=mod(atan(dot(v,ahead),v.x)/.78539816+8.,8.); vec3 r=cross(up,v); vShade=.86+.2*fract(place.x*7.3+place.z*3.1);
      vEye=base+up*place.w*.5-cameraPosition; vec4 mvPosition=viewMatrix*vec4(base+(r*position.x*${WIDE * TALL}+up*(position.y+.485)*${TALL})*place.w,1.); gl_Position=projectionMatrix*mvPosition; 
${THREE.ShaderChunk.fog_vertex}
 }`,
    fragmentShader: `uniform sampler2D firs; uniform vec3 sun; varying vec3 vEye; varying vec2 vUv2; varying float vKind,vSide,vShade; 
${THREE.ShaderChunk.fog_pars_fragment}
 ${sheet}
      void main(){ float k=floor(vSide), f=smoothstep(.3,.7,vSide-k); vec2 dx=dFdx(vUv2)*vec2(.125,.3333)*.75, dy=dFdy(vUv2)*vec2(.125,.3333)*.75;
      vec4 c=mix(textureGrad(firs,spot(k,vUv2),dx,dy),textureGrad(firs,spot(k+1.,vUv2),dx,dy),f); float a=smoothstep(.3,.7,c.a); if(a<.05) discard;
      // against the sun, light comes through the thin outer twigs
      float thin=1.-smoothstep(.25,.95,textureLod(firs,spot(k,vUv2),3.5).a), through=pow(max(dot(normalize(vEye),sun),0.),6.); c.rgb+=(c.rgb*1.6+vec3(.10,.085,.05))*vec3(1.,.88,.62)*thin*through*1.5;
      gl_FragColor=vec4(c.rgb*vShade,a); gl_FragColor=linearToOutputTexel(gl_FragColor); 
${THREE.ShaderChunk.fog_fragment}
 }`,
  }), places);
  trees.material.uniforms.firs.value = picture;
  // their shadows, laid along the snow away from the sun
  const a = SUN[1], sun = sunWay(slope), fall = up.clone().addScaledVector(sun, -up.y / sun.y), side = V(-sin(a), 0, cos(a));
  const shaded = places.filter(p => !p.y && p.shadow !== false && (p.x < 0 || p.x + fall.x * p.size * .8 > p.clear));
  if (shaded.length) cards(card, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), firs: { value: picture }, fall: { value: fall }, across: { value: side } },
    vertexShader: `attribute vec4 place; attribute float kind; uniform vec3 fall,across; varying vec2 vUv2; varying float vKind; 
${THREE.ShaderChunk.fog_pars_vertex}

      void main(){ vUv2=uv; vKind=kind; vec3 p=(modelMatrix*vec4(place.xyz,1.)).xyz+(across*position.x*${WIDE}+fall*(position.y+.485))*place.w; p.y=.005; vec4 mvPosition=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mvPosition; 
${THREE.ShaderChunk.fog_vertex}
 }`,
    fragmentShader: `uniform sampler2D firs; varying vec2 vUv2; varying float vKind; uniform float fogNear,fogFar; varying float vFogDepth; ${sheet}
      void main(){ float a=textureLod(firs,spot(1.,vUv2),1.5+vUv2.y*2.5).a; gl_FragColor=vec4(.20,.31,.52,a*mix(.62,.4,vUv2.y)*(1.-smoothstep(fogNear,fogFar*.6,vFogDepth))); gl_FragColor=linearToOutputTexel(gl_FragColor); }`,
  }), shaded).renderOrder = .5;
  return group;
};

/** Where the firs stand: thick woods on both sides, repeating so the run can go on for ever. Returns [places, repeat, hillside]. */
export const plant = (ground, close, lift = 0) => {
  const L = ground.length || 15, repeat = L * max(1, ceil((close ? 24 : 150) / L)), edge = (ground.wide || 0) + (close ? 2.4 : ground.kind === 'pipe' ? 11 : 7.5), list = [];
  const rows = close ? 7 : 8, n = round(repeat / (close ? 4.2 : 5)), tiles = ceil((close ? 70 : 240) / repeat), hill = close ? null : new Hillside(edge + 5, repeat, lift);
  for (let i = 0; i < n; i++) for (let row = 0; row < rows; row++) for (const side of [-1, 1]) {
    const s = i * 13.1 + row * 71.7 + side * 5.9, a = hash(s), b = hash(s + 1.3), c = hash(s + 2.9), d = hash(s + 4.7);
    if (!close && d < .5 - row * .12) continue;
    const x = side * (edge + row * (close ? 2.6 : 4.4) + a * (close ? 1.8 : 3.8)), z = (i + b * .9) / n * repeat, size = (close ? 5.5 : 6.5) + 5.5 * c * c + row * .35;
    let y = lift;
    if (hill && side < 0) { if (hash(s + 6.6) > .5 || hill.steep(x, z) > .55) continue; y = hill.h(x, z); if (y > lift + .05) y -= .25; }
    for (let k = -tiles; k <= tiles; k++) list.push({ x, y, z: z + k * repeat, size, kind: floor(hash(s + 8.1) * 2.999), clear: (ground.wide || 0) + 1.6 });
  }
  return [list, repeat, hill];
};
