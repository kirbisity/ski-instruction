// The camera's last steps: glare round bright light, sun shafts between the trees, darker corners, warm light and blue shade.
import * as THREE from 'three';

// Drawing into a buffer skips three's own film curve, so give the materials the same curve there.
THREE.ShaderChunk.common += `
vec3 lateFilm(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*(c/.6); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }`;
THREE.ShaderChunk.tonemapping_fragment += `
#ifndef TONE_MAPPING
gl_FragColor.rgb=lateFilm(gl_FragColor.rgb);
#endif`;

const quad = 'varying vec2 at; void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (fragmentShader, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader: `varying vec2 at; uniform sampler2D from; ${fragmentShader}`, uniforms: { from: { value: null }, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false, ...more });
const LEVELS = 4;

export class Finish {
  constructor(renderer) {
    this.renderer = renderer; this.able = !!renderer.extensions.get('EXT_color_buffer_float') || !!renderer.extensions.get('EXT_color_buffer_half_float'); this.size = new THREE.Vector2(); this.targets = [];
    const step = { value: new THREE.Vector2() }, cut = { value: 0 }, share = { value: 1 };
    this.down = pass('uniform vec2 step1; uniform float cut; vec3 g(vec2 o){ return texture2D(from,at+o*step1).rgb; } void main(){ vec3 c=(g(vec2(0.))*4.+g(vec2(1.))+g(vec2(-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.)))/8.; float l=dot(c,vec3(.21,.72,.07)); gl_FragColor=vec4(c*max(l-cut,0.)/max(l,1e-4)/(1.-cut),1.); }', { step1: step, cut });
    this.up = pass('uniform vec2 step1; uniform float share; vec3 g(vec2 o){ return texture2D(from,at+o*step1).rgb; } void main(){ gl_FragColor=vec4((g(vec2(2.,0.))+g(vec2(-2.,0.))+g(vec2(0.,2.))+g(vec2(0.,-2.))+(g(vec2(1.))+g(vec2(-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.)))*2.)/12.*share,1.); }', { step1: step, share }, { blending: THREE.AdditiveBlending, transparent: true });
    // walk from each point towards the sun, adding the bright sky met on the way: a trunk in between leaves a dark streak
    this.rays = pass(`uniform vec3 sun; void main(){ vec2 gap=(sun.xy-at)*vec2(sun.z,1.), pace=(sun.xy-at)*.9/20.; vec2 p=at+pace*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); float sum=0.;
      for(int i=0;i<20;i++){ vec2 q=clamp(p,.002,.998); float l=dot(texture2D(from,q).rgb,vec3(.21,.72,.07)), near=exp(-dot((sun.xy-p)*vec2(sun.z,1.),(sun.xy-p)*vec2(sun.z,1.))*9.); sum+=smoothstep(.30,.62,l)*near; p+=pace; }
      gl_FragColor=vec4(vec3(1.,.90,.74)*sum/20.*exp(-length(gap)*1.5),1.); }`, { sun: { value: new THREE.Vector3() } });
    this.last = pass(`uniform sampler2D glow,shafts; uniform vec3 amount; uniform vec2 lens; void main(){ vec3 c=texture2D(from,at).rgb; vec3 more=texture2D(glow,at).rgb*amount.x+texture2D(shafts,at).rgb*amount.y; c=c+more*(1.-clamp(c,0.,1.)*.75);
      vec2 off=(at-.5)*2.*lens; float k=1./(1.+dot(off,off)); c*=mix(1.,k*k,.45); float l=dot(c,vec3(.21,.72,.07)); c=mix(vec3(l),c,1.10)*1.07; c*=1.+amount.z*(sqrt(max(l,0.))-.62)*vec3(1.,.15,-1.);
      gl_FragColor=vec4(clamp(c,0.,1.),1.); gl_FragColor=linearToOutputTexel(gl_FragColor); gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; }`, { glow: { value: null }, shafts: { value: null }, amount: { value: new THREE.Vector3(.42, .55, .07) }, lens: { value: new THREE.Vector2() } });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.last); this.sheet.frustumCulled = false; this.stage = new THREE.Scene().add(this.sheet); this.eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  fit() {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size); if (this.main?.width === x && this.main.height === y) return; for (const t of this.targets) t.dispose();
    const make = (k, more) => new THREE.WebGLRenderTarget(Math.max(1, x >> k), Math.max(1, y >> k), { type: THREE.HalfFloatType, depthBuffer: false, ...more });
    this.main = make(0, { depthBuffer: true, samples: 4 }); this.levels = Array.from({ length: LEVELS }, (_, i) => make(i + 2)); this.half = make(1); this.ray = make(2); this.targets = [this.main, this.half, this.ray, ...this.levels];
  }
  run(material, from, to, step = 1, cut = 0) {
    const u = material.uniforms; u.from.value = from.texture; if (u.step1) u.step1.value.set(step / from.width, step / from.height); if (u.cut) u.cut.value = cut;
    this.sheet.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.stage, this.eye);
  }
  draw(scene, camera, way) {
    this.fit(); const { renderer: r, levels, half } = this, clear = r.autoClear; r.setRenderTarget(this.main); r.render(scene, camera);
    this.run(this.down, this.main, half); this.run(this.down, half, levels[0], 1, .84); for (let i = 1; i < LEVELS; i++) this.run(this.down, levels[i - 1], levels[i]);
    // the sun's place in the picture; no shafts when it is behind the camera or far outside
    const s = way.clone().multiplyScalar(400).add(camera.position), ahead = way.dot(camera.getWorldDirection(new THREE.Vector3())); s.project(camera);
    const out = Math.max(Math.abs(s.x), Math.abs(s.y)), rays = ahead > .1 ? Math.min(1, Math.max(0, (1.9 - out) / .8)) : 0;
    if (rays) { this.rays.uniforms.sun.value.set(s.x / 2 + .5, s.y / 2 + .5, camera.aspect); this.run(this.rays, half, this.ray); }
    r.autoClear = false; this.up.uniforms.share.value = .8; for (let i = LEVELS - 1; i > 0; i--) this.run(this.up, levels[i], levels[i - 1], .5); r.autoClear = clear;
    const u = this.last.uniforms, t = Math.tan(camera.fov * Math.PI / 360); u.glow.value = levels[0].texture; u.shafts.value = this.ray.texture; u.amount.value.y = .55 * rays; u.lens.value.set(t * camera.aspect, t); this.run(this.last, this.main, null);
  }
}
