// The 3D stage on a page: snow, tracks, camera views and playback controls around one lesson's movement.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Skier, solve, rad } from './skier.js';
import { LESSONS, BOX, PIPE } from './motions.js';
import { light, Snow, Tracks, Spray, Drift, trail, forest, plant, stayAbove } from './scene.js';
import { gearScene } from './gear.js';
import { Finish } from './finish.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { cos, sin, abs, min, max, round, PI } = Math;

const WORDS = {
  en: { right: 'Right way', wrong: 'Mistake', front: 'Front', side: 'Side', behind: 'Behind', top: 'Above', play: 'Play', pause: 'Pause', slow: 'Slow motion', drag: 'Drag to look around',
    outside: 'Outside ski', inside: 'Inside leg', start: 'Start: change edges', middle: 'Middle: ride the outside ski', end: 'End: let go', loading: 'Loading the 3D skier', none: 'This browser cannot show 3D.', time: 'Move through the action' },
  zh: { right: '正确动作', wrong: '常见错误', front: '正面', side: '侧面', behind: '后面', top: '俯视', play: '播放', pause: '暂停', slow: '慢动作', drag: '拖动可换角度',
    outside: '外侧板', inside: '内侧腿', start: '开始：换刃', middle: '中段：踩稳外侧板', end: '结束：放开板刃', loading: '正在加载 3D 模型', none: '此浏览器无法显示 3D。', time: '拖动查看动作' },
};
const VIEWS = { front: [1.4, .62, 4.9], side: [4.9, .42, .5], behind: [-1.5, .85, -5.3], top: [.01, 6.2, -.5] };

const furniture = async (lesson, motion, base) => {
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
    copies(z => [[red, .25, 1], [blue, .75, -1]].map(([m, part, side]) => { const o = m.scene.clone(true); o.traverse(c => { c.castShadow = true; if (c.isMesh) { c.material.emissive.copy(c.material.color); c.material.emissiveIntensity = .3; } });   // sun shows through the cloth
      o.position.set(side * (ground.wide - 1.1), 0, z + part * L); return o; }));
  }
  if (lesson.props === 'gates') {
    const net = (await new GLTFLoader().loadAsync(`${base}bnet_section_2m.glb`)).scene, each = L / round(L / 2), n = round(L / each), m = new THREE.Matrix4(); net.updateMatrixWorld(true);
    net.traverse(c => {
      if (!c.isMesh) return; const all = new THREE.InstancedMesh(c.geometry, c.material, n * (2 * span + 1) * 2); let i = 0;
      for (let k = -span * n; k < (span + 1) * n; k++) for (const side of [-1, 1]) all.setMatrixAt(i++, m.makeTranslation(side * (ground.wide + 2.6), 0, k * each).multiply(new THREE.Matrix4().makeScale(1, 1, each / 2)).multiply(c.matrixWorld));
      if (c.material.transparent) Object.assign(c.material, { transparent: false, alphaTest: .35, alphaToCoverage: true }); all.frustumCulled = false; g.add(all);
    });
  }
  if (lesson.props === 'funnel') copies(z => [1, -1].flatMap(side => Array.from({ length: 10 }, (_, i) => { const c = new THREE.Mesh(new THREE.ConeGeometry(.16, .42, 12), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: .6 })); c.position.set(side * (4 - i * .29), .21, z + i * 3.2); c.castShadow = true; return c; })));
  if (lesson.chair) {
    const wood = '#b98b5a'; g.add(block(.46, .05, .44, wood, .5, -.42));
    for (const x of [-.19, .19]) for (const z of [-.6, -.24]) { const l = block(.045, .5, .045, wood, .25, z); l.position.x = x; g.add(l); }
    g.add(block(.46, .5, .04, wood, .82, -.64));
  }
  g.userData.repeat = L; return g;
};

const element = (tag, attributes = {}, ...children) => { const e = document.createElement(tag); Object.assign(e, attributes); e.append(...children); return e; };

export const mount = async (box, { lesson: id, base, lang = 'en', hero = false }) => {
  const w = WORDS[lang], lesson = LESSONS[id];
  const canvas = element('canvas'), note = element('p', { className: 'wait', textContent: w.loading });
  canvas.style.opacity = 0; box.append(canvas, note);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.keepFrames }); } catch { note.textContent = w.none; return; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  const slope = rad(lesson.gear || lesson.chair ? 0 : lesson.slope || 15), up = V(0, cos(slope), -sin(slope));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 2, lesson.gear ? .03 : .15, 1100);
  camera.up.copy(up);
  const assets = base.replace(/models\/$/, 'scene/'), sunlight = await light(scene, renderer, assets, slope, !!lesson.gear), floorAt = (x, z) => gear ? gear.floor : max(snow.h(x, z), hill ? hill.h(x, z) : -9);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableZoom: !hero, minDistance: lesson.gear ? .5 : 2.4, maxDistance: 14, enableDamping: true });
  canvas.style.touchAction = 'pan-y';

  const finish = lesson.gear ? null : new Finish(renderer);
  let gear, skier, snow, tracks, spray, drift, props, woods, hill, rocks, mode = 'right', motion = lesson.right;
  if (lesson.gear) {
    gear = await gearScene(lesson.gear, base, lang); scene.add(gear.group); scene.background = scene.environment; scene.backgroundBlurriness = .25; scene.backgroundIntensity = .8;
  } else {
    const [s, grain] = await Promise.all([Skier.load(base), new THREE.TextureLoader().loadAsync(`${assets}snow.jpg`)]);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = 8;
    skier = s; snow = new Snow(motion.ground, lesson.ice, grain, lesson.props === 'trees'); tracks = new Tracks(grain); spray = new Spray(slope); drift = new Drift(sunlight.way);
    const [places, repeat, side] = plant(motion.ground, lesson.props === 'trees', motion.ground.kind === 'pipe' ? snow.h(20) : 0); hill = side;
    [props, woods, rocks] = await Promise.all([furniture(lesson, motion, base), forest(assets, slope, places), hill?.build(assets, slope)]); if (rocks) scene.add(rocks); woods.userData.repeat = repeat;
    scene.add(skier.group, snow.group, ...tracks.lines, spray.mesh, drift.mesh, props, woods);
  }

  const target = V(), offset = V();
  let view = hero ? 'behind' : lesson.view || 'side';
  const views = element('div', { className: 'views' });
  const place = name => {
    view = name; fit();
    const [x, y, z] = lesson.gear ? gear.views[name] : VIEWS[name], s = lesson.gear ? 1 : hero ? 1.25 : lesson.right.ground.kind === 'jump' ? 1.3 : lesson.right.ground.kind === 'pipe' ? 1.6 : 1;
    // the views are upright: turn them from the slope's frame to the true vertical
    offset.set(x * s, y * s, z * s).applyAxisAngle(V(1, 0, 0), -slope * .6);
    const narrow = max(1, .95 / camera.aspect); camera.position.copy(target).addScaledVector(offset, narrow); controls.target.copy(target); controls.update(); stayAbove(camera, target, floorAt, gear ? .06 : .3);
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

  let sharp = 1, slowFrames = 0;
  const fit = () => {
    const width = box.clientWidth, height = box.clientHeight; if (!width || !height) return;
    renderer.setPixelRatio(min(devicePixelRatio, 2) * sharp); renderer.setSize(width, height, false); camera.aspect = width / height;
    if (hero) camera.setViewOffset(width, height, width > 900 ? -width * .14 : 0, width > 900 ? -height * .10 : -height * .2, width, height);
    else if (!gear && view !== 'top') camera.setViewOffset(width, height, 0, -height * (view === 'behind' ? .07 : .06), width, height); else camera.clearViewOffset();   // the skier low in the picture, the mountains above
    camera.updateProjectionMatrix(); if (spray) for (const s of [spray, drift]) s.mesh.material.uniforms.tall.value = height * renderer.getPixelRatio() / 2;
  };
  let ready = false;
  const draw = () => {
    if (gear) { gear.pose((t / gear.period % 1 + 1) % 1); if (!ready) { target.copy(gear.target); } sunlight.aim(target); for (const tag of tags) pin(tag, tag.point(), tag.show?.(t / gear.period % 1) ?? true); }
    else {
      const pose = motion.pose(t), k = solve(pose); skier.pose(k);
      const kind = motion.ground.kind, y = kind === 'pipe' ? pose.at.y * .75 + .9 : kind === 'jump' ? pose.at.y * .55 + 1 : kind === 'bumps' ? 1 : .86;
      const now = V(pose.at.x * (kind === 'pipe' ? .62 : 1), y, pose.at.z), moved = now.clone().sub(target);
      target.copy(now); if (ready) { camera.position.add(moved); controls.target.add(moved); }
      const been = trail(motion, t, snow), deep = kind === 'powder';
      snow.follow(pose.at.z); tracks.set(been, snow, deep); spray.set(been, snow, deep); drift.set(t, target); sunlight.aim(target);
      for (const g of [props, woods, rocks]) if (g?.userData.repeat) g.position.z = round(pose.at.z / g.userData.repeat) * g.userData.repeat;
      for (const tag of tags) { const s = pose.lean > 0 ? 1 : 0, foot = k.feet[tag.mark === 'inside' ? s : 1 - s]; pin(tag, tag.mark === 'inside' ? foot.knee : foot.base.clone().add(V(0, .25, 0)), abs(pose.lean) > 9); }
      if (phase) { const h = (t / motion.period * 2 % 1 + 1) % 1; phase.textContent = h < .3 ? w.start : h < .7 ? w.middle : w.end; }
    }
    if (!ready) { fit(); ready = true; place(view); canvas.style.opacity = 1; }
    controls.update(); stayAbove(camera, target, floorAt, gear ? .06 : .3); if (finish?.able && sharp > .7) finish.draw(scene, camera, sunlight.way); else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
    if (bar && document.activeElement !== bar || bar && playing) bar.value = (t / period() % 1) * 1000;
  };
  new ResizeObserver(() => { fit(); if (ready) draw(); }).observe(box);
  let seen = true, last = performance.now();
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(box);
  const loop = now => {
    const took = now - last, dt = min(.05, took / 1000); last = now;
    // a slow phone gets a softer picture instead of a jerky one
    if (seen && !document.hidden && took < 400) { slowFrames = max(0, slowFrames + (took > 30 ? 1 : -1)); if (slowFrames > 45 && sharp > .5) { sharp *= .8; slowFrames = 0; fit(); } }
    if (seen && !document.hidden) { if (playing) t += dt * (slow ? .3 : 1) * (hero ? .8 : 1); if (t > period() * 400) t = 0; draw(); }
    requestAnimationFrame(loop);
  };
  note.remove(); box.querySelector('img')?.remove(); draw(); if (!window.keepFrames) requestAnimationFrame(loop);
  return { show(time, name, m) { if (m && lesson[m]) { mode = m; motion = lesson[m]; skier.wear(m === 'wrong'); } t = time * period(); draw(); if (name) { place(name); } draw(); return canvas; },
    /** For tests: put the camera at `from` the skier, draw, and say how far above the snow it ended up. */
    probe(time, m, from) { if (lesson[m]) motion = lesson[m]; t = time * period(); draw(); camera.position.copy(target).add(V(...from)); draw(); return camera.position.y - floorAt(camera.position.x, camera.position.z); },
    end() { renderer.dispose(); renderer.forceContextLoss(); } };
};

const box = document.querySelector('[data-stage]');
if (box) mount(box, { lesson: box.dataset.stage, base: box.dataset.models, lang: document.documentElement.lang.startsWith('zh') ? 'zh' : 'en', hero: 'hero' in box.dataset });
if (window.keepFrames) window.mountStage = mount;
export { LESSONS };
if (window.keepFrames) window.LESSONS = LESSONS;
