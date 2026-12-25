// The 3D stage on a page: snow, tracks, camera views and playback controls around one lesson's movement.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Skier, solve, rad } from './skier.js';
import { LESSONS, BOX, PIPE, jumpHeight, smooth } from './motions.js';
import { gearScene } from './gear.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { sin, cos, tan, abs, min, max, PI } = Math;

const WORDS = {
  en: { right: 'Right way', wrong: 'Mistake', front: 'Front', side: 'Side', behind: 'Behind', top: 'Above', play: 'Play', pause: 'Pause', slow: 'Slow motion', drag: 'Drag to look around',
    outside: 'Outside ski', inside: 'Inside leg', start: 'Start: change edges', middle: 'Middle: ride the outside ski', end: 'End: let go', loading: 'Loading the 3D skier', none: 'This browser cannot show 3D.', time: 'Move through the action' },
  zh: { right: '正确动作', wrong: '常见错误', front: '正面', side: '侧面', behind: '后面', top: '俯视', play: '播放', pause: '暂停', slow: '慢动作', drag: '拖动可换角度',
    outside: '外侧板', inside: '内侧腿', start: '开始：换刃', middle: '中段：踩稳外侧板', end: '结束：放开板刃', loading: '正在加载 3D 模型', none: '此浏览器无法显示 3D。', time: '拖动查看动作' },
};
const VIEWS = { front: [1.3, 1.1, 4.9], side: [4.8, .9, .3], behind: [-.9, 1.7, -4.6], top: [.01, 6.2, -.5] };

const noise = (x, z) => sin(x * 1.7 + z * .6) * .5 + sin(z * 2.3 - x * .9) * .3 + sin(x * 4.1 + z * 3.7) * .2;
const heights = g => ({
  bumps: (x, z) => g.size * (.5 - .5 * cos(4 * PI * z / g.length)) * (.72 + .28 * cos(x * 2.1)),
  powder: (x, z) => .05 * noise(x, z), jump: (x, z) => jumpHeight(z) * smooth(3.4, 2.2, abs(x)),
  pipe: x => { const w = PIPE.radius * sin(rad(78)); const a = min(abs(x), w); const top = PIPE.radius * (1 - cos(rad(78))); return abs(x) > w ? top + (abs(x) - w) * .02 : PIPE.radius - Math.sqrt(PIPE.radius ** 2 - a * a); },
}[g.kind] || (() => 0));

class Snow {
  constructor(ground, slope, ice, texture) {
    const fine = ['bumps', 'jump', 'pipe', 'powder'].includes(ground.kind);
    this.ground = ground; this.h = heights(ground); this.w = ground.kind === 'pipe' ? 22 : 70; this.l = 110;
    this.nx = ground.kind === 'pipe' ? 120 : fine ? 70 : 2; this.nz = ground.kind === 'pipe' ? 2 : fine ? 300 : 2;
    const g = this.geometry = new THREE.PlaneGeometry(this.w, this.l, this.nx, this.nz).rotateX(-PI / 2);
    this.groomed = ['piste', 'box', 'rail', 'jump'].includes(ground.kind);
    const normalMap = texture; normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(this.w / 2, this.l / 2);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: ice ? '#c3dcf2' : '#f7faff', roughness: ice ? .22 : .92, normalMap: this.groomed ? normalMap : null, normalScale: new THREE.Vector2(ice ? .2 : .55, ice ? .2 : .55) }));
    this.mesh.receiveShadow = true; this.map = normalMap; this.fine = fine;
    if (fine) this.shape(0);
  }
  shape(z0) {
    const p = this.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.h(p.getX(i), p.getZ(i) + z0));
    p.needsUpdate = true; this.geometry.computeVertexNormals(); this.z0 = z0;
  }
  follow(z) {
    // move in whole repeats, so the snow stays still under the skier
    const step = this.fine ? this.ground.length || 1 : 2, z0 = Math.round(z / step) * step;
    this.mesh.position.z = z0;
  }
}

/** Two ribbons in the snow behind the skis, worked out from where the skis have been. */
class Tracks {
  constructor(count = 150) {
    this.count = count; this.lines = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), index = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 6).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      for (let i = 0; i < count - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      g.setIndex(index);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#8fb2dc', transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.frustumCulled = false; return m;
    });
  }
  set(motion, t, snow, still) {
    const step = .035, f = V(), side = V();
    this.lines.forEach((line, i) => {
      const p = line.geometry.attributes.position; let last = null, broken = false;
      for (let j = 0; j < this.count; j++) {
        const when = t - j * step, pose = { yaw: 0, ...motion.pose(still ? max(Math.floor(t / motion.period) * motion.period, when) : when) };
        const yaw = rad(pose.yaw + (pose.skiYaw?.[i] || 0) + (i ? 1 : -1) * (pose.wedge || 0)), r = V(-cos(rad(pose.yaw)), 0, sin(rad(pose.yaw)));
        const o = pose.at.clone().addScaledVector(r, (i ? 1 : -1) * (pose.width ?? .24) / 2);
        const up = (pose.lift?.[i] || 0) > .004 || o.y > snow.h(o.x, o.z) + .12;
        o.y = snow.h(o.x, o.z) + .012;
        if (last) f.copy(last).sub(o); else f.set(sin(yaw), 0, cos(yaw));
        f.y = 0; const moving = f.length() > .002; if (moving) f.normalize();
        const skid = moving ? abs(sin(yaw - Math.atan2(f.x, f.z))) : 0;
        broken = up || !moving && j > 0;
        const half = broken ? 0 : .03 + skid * .62;
        side.set(f.z, 0, -f.x);
        const a = o.clone().addScaledVector(side, half), b = o.clone().addScaledVector(side, -half);
        p.setXYZ(2 * j, a.x, a.y, a.z); p.setXYZ(2 * j + 1, b.x, b.y, b.z); last = o;
      }
      p.needsUpdate = true;
    });
  }
}

const tree = (x, z, size, tiltBack) => {
  const g = new THREE.Group(), green = new THREE.MeshStandardMaterial({ color: '#23513f', roughness: 1, flatShading: true }), white = new THREE.MeshStandardMaterial({ color: '#eef4fb', roughness: 1, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.12, .16, 1, 7), new THREE.MeshStandardMaterial({ color: '#5a4232', roughness: 1 })); trunk.position.y = .5; g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.25 - i * .26, 1.5, 9), green); c.position.y = 1.35 + i * .82; c.rotation.y = i + x; g.add(c);
    const s = new THREE.Mesh(new THREE.ConeGeometry(.8 - i * .17, .62, 9), white); s.position.y = 1.83 + i * .82; s.rotation.y = i + x; g.add(s);
  }
  g.traverse(o => { o.castShadow = true }); g.scale.setScalar(size); g.rotation.x = -tiltBack; g.position.set(x, 0, z); return g;
};

const furniture = async (lesson, motion, base, slope) => {
  const g = new THREE.Group(), { ground } = motion, L = ground.length || 0;
  const span = L ? Math.max(1, Math.ceil(56 / L)) : 0, copies = make => { for (let n = -span; n <= span; n++) g.add(...[make(n * L)].flat()); };
  const block = (w, h, l, colour, y, z, more = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color: colour, roughness: .5, ...more })); m.position.set(0, y, z); m.castShadow = m.receiveShadow = true; return m; };
  const mid = (BOX.from + BOX.to) / 2, long = BOX.to - BOX.from;
  if (ground.kind === 'box') copies(z => [block(.62, BOX.height - .02, long, '#1f6fe0', BOX.height / 2, z + mid), block(.56, .02, long, '#ffc53d', BOX.height - .005, z + mid)]);
  if (ground.kind === 'rail') copies(z => {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, long, 16).rotateX(PI / 2), new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: .3, metalness: .4 })); bar.position.set(0, BOX.height - .07, z + mid); bar.castShadow = true;
    return [bar, block(.08, BOX.height, .08, '#3a4456', BOX.height / 2 - .1, z + BOX.from + .6), block(.08, BOX.height, .08, '#3a4456', BOX.height / 2 - .1, z + BOX.to - .6)];
  });
  if (lesson.props === 'gates') {
    const loader = new GLTFLoader(), [red, blue] = await Promise.all(['gate_red', 'gate_blue'].map(n => loader.loadAsync(`${base}${n}.glb`)));
    copies(z => [[red, .25, 1], [blue, .75, -1]].map(([m, part, side]) => { const o = m.scene.clone(true); o.traverse(c => { c.castShadow = true }); o.position.set(side * (ground.wide - 1.1), 0, z + part * L); return o; }));
  }
  if (lesson.props === 'funnel') copies(z => [1, -1].flatMap(side => Array.from({ length: 10 }, (_, i) => { const c = new THREE.Mesh(new THREE.ConeGeometry(.16, .42, 12), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: .6 })); c.position.set(side * (4 - i * .29), .21, z + i * 3.2); c.castShadow = true; return c; })));
  // trees by the run, repeating with the movement so the loop has no jump
  if (ground.kind !== 'pipe') {
    const close = lesson.props === 'trees', gap = close ? 1 : 2.1, repeat = L || 14, n = max(1, Math.round(repeat / (close ? 5 : 9)));
    for (let k = -Math.ceil(56 / repeat); k <= Math.ceil(56 / repeat); k++) for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
      const wobble = sin(i * 12.9 + side * 4.1), x = side * ((ground.wide || 0) + (close ? 2.5 : 8) + abs(wobble) * (close ? 1.2 : 5));
      g.add(tree(x, (k + (i + .5 + wobble * .2) / n) * repeat, .85 + abs(wobble) * .5, slope));
      if (close || i % 2) g.add(tree(x + side * (4 + abs(wobble) * 3), (k + (i + .1) / n) * repeat, 1.1, slope));
    }
  }
  if (lesson.chair) {
    const wood = '#b98b5a'; g.add(block(.46, .05, .44, wood, .5, -.42));
    for (const x of [-.19, .19]) for (const z of [-.6, -.24]) { const l = block(.045, .5, .045, wood, .25, z); l.position.x = x; g.add(l); }
    g.add(block(.46, .5, .04, wood, .82, -.64));
  }
  return g;
};

const element = (tag, attributes = {}, ...children) => { const e = document.createElement(tag); Object.assign(e, attributes); e.append(...children); return e; };

export const mount = async (box, { lesson: id, base, lang = 'en', hero = false }) => {
  const w = WORDS[lang], lesson = LESSONS[id];
  const canvas = element('canvas'), note = element('p', { className: 'wait', textContent: w.loading });
  canvas.style.opacity = 0; box.append(canvas, note);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!window.keepFrames }); } catch { note.textContent = w.none; return; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.12;
  const slope = rad(lesson.gear || lesson.chair ? 0 : lesson.slope || 15), up = V(0, cos(slope), -sin(slope));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 2, .05, 220);
  camera.up.copy(up);
  const sky = '#bcd9f5'; scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog('#dcebfa', 22, 62);
  scene.add(new THREE.HemisphereLight('#e6f1ff', '#b9cbe2', 2.1));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  scene.add(sun, sun.target);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableZoom: !hero, minDistance: lesson.gear ? .5 : 2, maxDistance: 14, enableDamping: true });
  canvas.style.touchAction = 'pan-y';

  let gear, skier, snow, tracks, mode = 'right', motion = lesson.right;
  if (lesson.gear) {
    gear = await gearScene(lesson.gear, base, lang); scene.add(gear.group); scene.fog = null; scene.background = new THREE.Color('#d7e2ef');
  } else {
    const [s, texture] = await Promise.all([Skier.load(base), new THREE.TextureLoader().loadAsync(`${base}snow.jpg`)]);
    skier = s; snow = new Snow(motion.ground, slope, lesson.ice, texture); tracks = new Tracks();
    scene.add(skier.group, snow.mesh, ...tracks.lines, await furniture(lesson, motion, base, slope));
  }

  const target = V(), offset = V();
  let view = lesson.view || 'side';
  const views = element('div', { className: 'views' });
  const place = name => {
    view = name;
    const [x, y, z] = lesson.gear ? gear.views[name] : VIEWS[name], s = lesson.gear ? 1 : hero ? 1.25 : lesson.right.ground.kind === 'jump' ? 1.3 : lesson.right.ground.kind === 'pipe' ? 1.7 : 1;
    // the views are upright: turn them from the slope's frame to the true vertical
    offset.set(x * s, y * s, z * s).applyAxisAngle(V(1, 0, 0), -slope * .6);
    const narrow = max(1, .95 / camera.aspect); camera.position.copy(target).addScaledVector(offset, narrow); controls.target.copy(target); controls.update();
    for (const b of views.children) b.setAttribute('aria-pressed', b.dataset.view === name);
  };

  // controls
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, slow = false, t = lesson.gear ? 0 : motion.period * .12, bar, playButton, phase;
  const period = () => gear ? gear.period : motion.period;
  const button = (text, on, data = {}) => { const b = element('button', { type: 'button', textContent: text, onclick: on }); Object.assign(b.dataset, data); return b; };
  if (!hero) {
    const top = element('div', { className: 'modes' }), low = element('div', { className: 'bar' });
    if (lesson.wrong) for (const m of ['right', 'wrong']) {
      const b = button(w[m], () => { mode = m; motion = lesson[m]; skier.wear(m === 'wrong'); box.dataset.mode = m; for (const c of top.children) c.setAttribute('aria-pressed', c === b); }, { mode: m });
      b.setAttribute('aria-pressed', m === 'right'); top.append(b);
    }
    playButton = button(playing ? w.pause : w.play, () => { playing = !playing; playButton.textContent = playing ? w.pause : w.play; });
    bar = element('input', { type: 'range', min: 0, max: 1000, value: 0, ariaLabel: w.time, oninput: () => { playing = false; playButton.textContent = w.play; t = bar.value / 1000 * period(); } });
    const slowButton = button(w.slow, () => { slow = !slow; slowButton.setAttribute('aria-pressed', slow); }); slowButton.setAttribute('aria-pressed', false);
    for (const name of Object.keys(gear ? gear.views : VIEWS)) views.append(button(gear ? gear.names?.[name] || w[name] : w[name], () => place(name), { view: name }));
    low.append(playButton, bar, slowButton);
    box.append(top); box.after(element('div', { className: 'controls' }, low, views));
    box.append(element('p', { className: 'drag', textContent: w.drag }));
    if (lesson.phases) { phase = element('p', { className: 'phase' }); box.append(phase); }
  }
  // labels that point at the skier
  const tags = (gear ? gear.labels : lesson.mark ? [{ text: w[lesson.mark], mark: lesson.mark }] : []).map(l => { const e = element('span', { className: 'tag', textContent: l.text }); if (!hero) box.append(e); return { ...l, e }; });
  const spot = V();
  const pin = (tag, point, show = true) => {
    spot.copy(point).project(camera); const on = show && spot.z < 1 && abs(spot.x) < .98 && abs(spot.y) < .98;
    tag.e.style.opacity = on ? 1 : 0; tag.e.style.transform = `translate(${(spot.x + 1) / 2 * canvas.clientWidth}px,${(1 - spot.y) / 2 * canvas.clientHeight}px) translate(-50%,-130%)`;
  };

  const fit = () => {
    const width = box.clientWidth, height = box.clientHeight; if (!width || !height) return;
    renderer.setPixelRatio(min(devicePixelRatio, 2)); renderer.setSize(width, height, false); camera.aspect = width / height;
    if (hero) camera.setViewOffset(width, height, width > 900 ? -width * .14 : 0, width > 900 ? 0 : -height * .14, width, height);
    camera.updateProjectionMatrix();
  };
  let ready = false;
  const draw = () => {
    if (gear) { gear.pose((t / gear.period % 1 + 1) % 1); if (!ready) { target.copy(gear.target); } sun.position.set(1.2, 3, 1.6).multiplyScalar(2); for (const tag of tags) pin(tag, tag.point(), tag.show?.(t / gear.period % 1) ?? true); }
    else {
      const pose = motion.pose(t), k = solve(pose); skier.pose(k);
      const kind = motion.ground.kind, y = kind === 'pipe' ? 1.8 : kind === 'jump' ? pose.at.y * .55 + 1 : kind === 'bumps' ? 1 : .86;
      const now = V(pose.at.x * (kind === 'pipe' ? .25 : 1), y, pose.at.z), moved = now.clone().sub(target);
      target.copy(now); if (ready) { camera.position.add(moved); controls.target.add(moved); }
      snow.follow(pose.at.z); tracks.set(motion, t, snow, motion.ground.still);
      sun.target.position.copy(target); sun.position.copy(target).add(V(7, 11, 3.5));
      for (const tag of tags) { const s = pose.lean > 0 ? 1 : 0, foot = k.feet[tag.mark === 'inside' ? s : 1 - s]; pin(tag, tag.mark === 'inside' ? foot.knee : foot.base.clone().add(V(0, .25, 0)), abs(pose.lean) > 9); }
      if (phase) { const h = (t / motion.period * 2 % 1 + 1) % 1; phase.textContent = h < .3 ? w.start : h < .7 ? w.middle : w.end; }
    }
    if (!ready) { fit(); ready = true; place(view); canvas.style.opacity = 1; }
    controls.update(); renderer.render(scene, camera);
    if (bar && document.activeElement !== bar || bar && playing) bar.value = (t / period() % 1) * 1000;
  };
  new ResizeObserver(() => { fit(); if (ready) draw(); }).observe(box);
  let seen = true, last = performance.now();
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(box);
  const loop = now => {
    const dt = min(.05, (now - last) / 1000); last = now;
    if (seen && !document.hidden) { if (playing) t += dt * (slow ? .3 : 1) * (hero ? .8 : 1); if (t > period() * 400) t = 0; draw(); }
    requestAnimationFrame(loop);
  };
  note.remove(); box.querySelector('img')?.remove(); draw(); if (!window.keepFrames) requestAnimationFrame(loop);
  return { show(time, name, m) { if (m && lesson[m]) { mode = m; motion = lesson[m]; skier.wear(m === 'wrong'); } t = time * period(); draw(); if (name) { place(name); } draw(); return canvas; }, end() { renderer.dispose(); renderer.forceContextLoss(); } };
};

const box = document.querySelector('[data-stage]');
if (box) mount(box, { lesson: box.dataset.stage, base: box.dataset.models, lang: document.documentElement.lang.startsWith('zh') ? 'zh' : 'en', hero: 'hero' in box.dataset });
if (window.keepFrames) window.mountStage = mount;
export { LESSONS };
if (window.keepFrames) window.LESSONS = LESSONS;
