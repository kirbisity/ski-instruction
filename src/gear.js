// Workshop scenes for the ski-care lessons: the game's ski, boot and binding with simple tools.
import * as THREE from 'three';
import { load } from './skier.js';

const { sin, cos, PI, min, max } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mat = (color, roughness = .5, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const part = (geometry, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
const T = {
  en: { cuff: 'Cuff', shell: 'Shell', buckles: 'Buckles', toe: 'Toe piece', heel: 'Heel piece', middle: 'Boot centre line', iron: 'Iron: always moving', wax: 'Thin layer of wax', scraper: 'Then scrape it off', side: 'Side of the edge', base: 'Base side of the edge', file: 'File in a guide', gouge: 'Gouge', fill: 'New base material', flat: 'Scraped flat', stone: 'Grinding stone', lines: 'Fine lines move water away' },
  zh: { cuff: 'Cuff', shell: 'Shell', buckles: '卡扣', toe: 'Toe piece', heel: 'Heel piece', middle: '雪鞋中线', iron: '熨斗：不要停', wax: '薄薄一层蜡', scraper: '再刮掉多余的蜡', side: '侧刃', base: '底刃', file: '锉刀配角度器', gouge: '底板划伤', fill: '补上底板材料', flat: '刮平', stone: '磨石', lines: '细纹帮助排水' },
};

export const gearScene = async (kind, base, lang) => {
  const w = T[lang], g = new THREE.Group(), bench = part(new THREE.BoxGeometry(7, .06, 5), mat('#d8c3a4', .7), 0, -.2, 0); g.add(bench);
  const wood = await new THREE.TextureLoader().loadAsync(base.replace(/models\/$/, 'scene/') + 'bench.jpg'); wood.colorSpace = THREE.SRGBColorSpace; wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(2.2, 1.6); wood.anisotropy = 8; bench.material.color.setRGB(2.6, 2.15, 1.7); Object.assign(bench.material, { map: wood, bumpMap: wood, bumpScale: 1.2 });
  const kit = await load(base, { ski: 'ski_sl_r15', binding: 'binding_race_plate_v2', boot: 'boot_r_mondo275_v2' });
  const tint = { boot_shell: '#eef1f5', boot_cuff: '#c8102e', boot_sole: '#1b2230', boot_strap: '#1b2230', boot_liner: '#2a3140', boot_tongue: '#2a3140', TopSheet_SL: '#c8102e', Base: '#1b2230', binding_plate: '#2a3140', binding_housing: '#4b566b', binding_accent: '#c8102e', binding_brake: '#1b2230' };
  for (const o of Object.values(kit)) o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (tint[m.material.name]) m.material.color.set(tint[m.material.name]); } });
  const wide = { front: [1.3, 1, 1.5], side: [2.4, .7, .1], top: [.01, 2.6, .3] };

  if (kind === 'boot') {
    let cuff; kit.boot.traverse(o => { if (/_cuff$/.test(o.name)) cuff = o }); kit.boot.position.y = -.17; g.add(kit.boot);
    return { group: g, floor: bench.position.y + .03, period: 4, target: V(0, 0, 0), views: { side: [-1.15, .3, .25], front: [-.55, .35, 1.05], behind: [-.5, .3, -1.05] },
      pose: u => { cuff.rotation.z = -.16 * (.5 - .5 * cos(2 * PI * u)); },
      labels: [{ text: w.cuff, point: () => V(0, .13, -.06) }, { text: w.shell, point: () => V(0, -.06, .1) }] };
  }
  if (kind === 'binding') {
    g.add(kit.ski, kit.binding); const line = part(new THREE.BoxGeometry(.13, .004, .008), mat('#ffb400', .5), 0, .042, 0); kit.binding.position.y = .017; g.add(line);
    return { group: g, floor: bench.position.y + .03, period: 5, target: V(0, 0, 0), views: { side: [-1.7, .75, .3], top: [.01, 1.9, .1], front: [-.7, .8, 1.5] },
      pose: u => { const z = .045 * sin(2 * PI * u); kit.binding.position.z = z; },
      labels: [{ text: w.toe, point: () => V(0, .09, .2 + kit.binding.position.z) }, { text: w.heel, point: () => V(0, .09, -.2 + kit.binding.position.z) }, { text: w.middle, point: () => V(.1, .03, 0) }] };
  }

  // the rest work on an upturned ski: base up
  const flipped = new THREE.Group(); flipped.add(kit.ski); flipped.rotation.z = PI; flipped.position.y = 0; g.add(flipped);
  for (const z of [-.45, .5]) g.add(part(new THREE.BoxGeometry(.09, .13, .1), mat('#39414f', .7), 0, -.105, z));
  if (kind === 'wax') {
    const iron = new THREE.Group(); iron.add(part(new THREE.BoxGeometry(.13, .02, .2), mat('#c9ced6', .25, .9), 0, .012, 0), part(new THREE.BoxGeometry(.11, .045, .17), mat('#c8102e', .45), 0, .045, 0), part(new THREE.TorusGeometry(.055, .013, 10, 20, PI).rotateY(PI / 2), mat('#1b2230', .6), 0, .07, 0)); g.add(iron);
    const film = part(new THREE.BoxGeometry(.066, .003, 1), mat('#ffd76a', .12, 0, { transparent: true, opacity: .75 }), 0, .012, 0); g.add(film);
    const scraper = part(new THREE.BoxGeometry(.15, .075, .006), mat('#8fd3ff', .1, 0, { transparent: true, opacity: .75 }), 0, .045, 0); scraper.rotation.x = -.5; g.add(scraper);
    const A = .7, B = -.6;
    return { group: g, floor: bench.position.y + .03, period: 8, target: V(0, 0, .05), views: { side: [-1.9, .85, .5], front: [-.8, .75, 1.7], top: [.01, 2.1, .1] },
      pose: u => {
        const a = ease(.02, .48, u), b = ease(.56, .97, u), ironing = u < .52;
        const z = A + (B - A) * a, s = A + (B - A) * b, from = ironing ? z : B, to = ironing ? A : s;
        iron.visible = ironing; iron.position.set(0, .014, z); scraper.visible = !ironing; scraper.position.z = s;
        film.visible = to - from > .01 || !ironing && s - B > .01; const lo = ironing ? z : B, hi = ironing ? A : s; film.scale.z = max(.001, hi - lo); film.position.z = (hi + lo) / 2;
      },
      labels: [{ text: w.iron, point: () => iron.position.clone().add(V(0, .12, 0)), show: u => u < .52 }, { text: w.wax, point: () => film.position.clone().add(V(0, .02, .05)), show: u => u > .2 && u < .52 }, { text: w.scraper, point: () => scraper.position.clone().add(V(0, .07, 0)), show: u => u >= .56 }] };
  }
  if (kind === 'edge') {
    const guide = new THREE.Group(); guide.add(part(new THREE.BoxGeometry(.07, .03, .09), mat('#1f6fe0', .4), -.012, .024, 0), part(new THREE.BoxGeometry(.012, .06, .09), mat('#1f6fe0', .4), .046, -.004, 0), part(new THREE.BoxGeometry(.005, .026, .2), mat('#9aa3b0', .35, .9), .037, .0, 0)); g.add(guide);
    return { group: g, floor: bench.position.y + .03, period: 5, target: V(0, 0, 0), views: { front: [.5, .4, .85], side: [1.5, .5, .2], top: [.01, 1.5, .1] },
      pose: u => { const s = u < .62 ? ease(0, .62, u) : 1 - ease(.62, 1, u); guide.position.set(.002, u < .62 ? .006 : .035, .4 - .8 * s); },
      labels: [{ text: w.file, point: () => guide.position.clone().add(V(0, .06, 0)) }, { text: w.side, point: () => V(.04, -.01, .28) }, { text: w.base, point: () => V(-.03, .012, .42) }] };
  }
  if (kind === 'repair') {
    const gouge = part(new THREE.CapsuleGeometry(.009, .16, 6, 12).rotateX(PI / 2), mat('#e9eef5', .9), .006, .004, 0); g.add(gouge);
    const fill = part(new THREE.CapsuleGeometry(.0095, .16, 6, 12).rotateX(PI / 2), mat('#2f86ff', .3), .006, .008, 0); g.add(fill);
    const scraper = part(new THREE.BoxGeometry(.15, .07, .004), mat('#c9ced6', .25, .9), 0, .04, 0); scraper.rotation.x = -.5; g.add(scraper);
    return { group: g, floor: bench.position.y + .03, period: 7, target: V(0, 0, 0), views: { front: [-.4, .5, .75], side: [-1, .45, .1], top: [.01, 1.1, .05] },
      pose: u => { const f = ease(.2, .5, u), s = ease(.62, .92, u); fill.visible = u > .2; fill.scale.z = max(.02, f); fill.position.z = -.08 * (1 - f); fill.position.y = .008 - .0065 * s; scraper.visible = u > .58; scraper.position.z = .2 - .4 * s; },
      labels: [{ text: w.gouge, point: () => V(0, .02, 0), show: u => u < .2 }, { text: w.fill, point: () => V(0, .025, 0), show: u => u >= .2 && u < .6 }, { text: w.flat, point: () => V(0, .02, -.05), show: u => u > .85 }] };
  }
  // stone grinding: the ski runs base down over a turning stone
  flipped.rotation.z = 0; g.remove(...g.children.filter(c => c.geometry?.parameters?.height === .13));
  const stone = part(new THREE.CylinderGeometry(.16, .16, .16, 48).rotateZ(PI / 2), mat('#8d98a8', .95), 0, -.17, 0); g.add(stone);
  const mark = part(new THREE.BoxGeometry(.162, .01, .03), mat('#e9eef5', .9), 0, .157, 0); const spin = new THREE.Group(); spin.position.copy(stone.position); spin.add(mark); g.add(spin); bench.position.y = -.36;
  const lines = new THREE.Group(); for (let i = -6; i <= 6; i++) lines.add(part(new THREE.BoxGeometry(.0015, .001, 1.2), mat('#aebbd0', .4), i * .0045, -.0075, .05)); kit.ski.add(lines);
  return { group: g, floor: bench.position.y + .03, period: 6, target: V(0, -.03, 0), views: { side: [-1.8, .1, .5], front: [-.7, -.12, 1.5], top: [.01, 2, .1] },
    pose: u => { flipped.position.set(0, .012, .5 * cos(2 * PI * u)); spin.rotation.x = u * PI * 24; },
    labels: [{ text: w.stone, point: () => V(0, -.12, .1) }, { text: w.lines, point: () => V(0, 0, .55 + flipped.position.z) }] };
};
