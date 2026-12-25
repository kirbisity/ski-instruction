"""Render snow-covered firs from eight sides, lit by the site's sun, for the cards in src/scene.js.
Run: blender -b -P art/trees.py -- PLANTS_FOLDER OUT_FOLDER [tree letters] [size]
PLANTS_FOLDER holds Poly Haven's fir_tree_01 (CC0) as prepared for the author's game."""
import bpy, sys, struct, math, numpy as np, os
src, out, *more = sys.argv[sys.argv.index('--') + 1:]
which = more[0] if more else 'abc'; H = int(more[1]) if len(more) > 1 else 768
SUN = (math.radians(38), math.radians(26.6))   # height, and turn from +x towards downhill
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def read(path):
    b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 4)[0]; o = 8; parts = []
    for _ in range(n):
        k = struct.unpack_from('<I', b, o)[0]; o += 4; name = b[o:o + k].decode(); o += k
        v, i = struct.unpack_from('<II', b, o); o += 8
        d = np.frombuffer(b, np.dtype([('p', '<f4', 3), ('n', 'i1', 4), ('t', '<f4', 2)]), v, o); o += v * 24
        parts.append((name, d, np.frombuffer(b, '<u4', i, o))); o += i * 4
    return parts

def material(name, diff, snow):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N = t.nodes; L = t.links; b = N['Principled BSDF'] if 'Principled BSDF' in N else N.new('ShaderNodeBsdfPrincipled')
    im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(diff)
    hue = N.new('ShaderNodeHueSaturation'); hue.inputs['Saturation'].default_value = .8; hue.inputs['Value'].default_value = .75; L.new(im.outputs[0], hue.inputs['Color'])
    geo = N.new('ShaderNodeNewGeometry'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], sep.inputs[0])
    noise = N.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1.6; noise.inputs['Detail'].default_value = 5; L.new(geo.outputs['Position'], noise.inputs['Vector'])
    up = N.new('ShaderNodeMath'); up.operation = 'ABSOLUTE'; L.new(sep.outputs[2], up.inputs[0])
    add = N.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; L.new(noise.outputs[0], add.inputs[0]); add.inputs[1].default_value = 1.7; L.new(up.outputs[0], add.inputs[2])
    ramp = N.new('ShaderNodeMapRange'); L.new(add.outputs[0], ramp.inputs[0]); ramp.inputs[1].default_value = snow; ramp.inputs[2].default_value = snow + .3
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; L.new(ramp.outputs[0], mix.inputs[0]); L.new(hue.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = (.9, .93, .97, 1)
    L.new(mix.outputs[2], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .8
    return m

sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); S.collection.objects.link(sun); sun.data.energy = 4.2; sun.data.angle = .01; sun.data.color = (1, .94, .86)
h, a = SUN; d = np.array([math.cos(h) * math.cos(a), -math.cos(h) * math.sin(a), math.sin(h)])
from mathutils import Vector
sun.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True; S.world.node_tree.nodes['Background'].inputs[0].default_value = (.45, .62, .95, 1); S.world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
bpy.ops.mesh.primitive_plane_add(size=60); g = bpy.context.object; g.visible_camera = False
gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.85, .88, .92, 1); g.data.materials.append(gm)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam; cam.data.type = 'ORTHO'; cam.data.clip_end = 200
S.render.engine = 'CYCLES'; S.cycles.samples = 48; S.cycles.use_denoising = False; S.render.film_transparent = True
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(x, 'use', True) for x in p.devices]; S.cycles.device = 'GPU'
except Exception as e: print('cpu', e)
S.view_settings.view_transform = 'Standard'; S.render.image_settings.color_mode = 'RGBA'
S.render.resolution_x = H // 2; S.render.resolution_y = H

for letter in which:
    objs = []; one = read(f'{src}/fir_tree_01/fir_tree_01_{'b' if letter == 'b' else 'a'}.bytes')
    y = np.concatenate([v['p'][:, 1] for n, v, _ in one if 'twig' in n]); low, top = np.percentile(y, 6), y.max()
    # two crowns turned against each other make a full tree; narrow the top and widen the foot like an alpine spruce
    for name, v, i, spin, big in [(*q, *c) for q in one for c in {'a': [(0, 1), (2.4, .97)], 'b': [(.5, 1), (3.1, .98)], 'c': [(1.2, 1), (3.6, .9), (5.2, .8)]}[letter]]:
        if spin > 1.3 and 'trunk' in name: continue
        p = v['p'][:, [0, 2, 1]] * (1, -1, 1); p[:, 2] = (p[:, 2] - low) * big; T = np.clip(p[:, 2] / (top - low), 0, 1); r = 1.02 * (1 - T) ** .85 + .12
        if 'trunk' in name: r = np.ones_like(r) * .8
        ca, sa = np.cos(spin), np.sin(spin); p = np.stack([(p[:, 0] * ca - p[:, 1] * sa) * r, (p[:, 0] * sa + p[:, 1] * ca) * r, p[:, 2]], 1); p[:, 2] = np.maximum(p[:, 2] - .10 * np.hypot(p[:, 0], p[:, 1]) * (1 - T), -.02); f = i.reshape(-1, 3)
        me = bpy.data.meshes.new(name)
        f = f[(p[f][:, :, 2] > -.015).any(1)]; me.from_pydata(p.tolist(), [], f.tolist()); uv = me.uv_layers.new(); uv.data.foreach_set('uv', v['t'][f.ravel()].ravel())
        me.polygons.foreach_set('use_smooth', [True] * len(f)); me.update()
        diff = {'bark': 'bark', 'dead_branches': 'bark', 'trunk_c': 'bark'}.get(name.replace('fir_tree_01_', ''), name.replace('fir_tree_01_', ''))
        me.materials.append(material(name, f'{src}/fir_tree_01/fir_tree_01_{diff}_diff_2k.jpg', 1.36 if 'twig' in name else 1.7))
        o = bpy.data.objects.new(name, me); S.collection.objects.link(o); objs.append((o, p))
    reach = max(np.hypot(p[:, 0], p[:, 1]).max() for _, p in objs); tall = max(p[:, 2].max() for _, p in objs); shrink = min(1, .243 * tall / reach)
    for o, p in objs: o.scale = (shrink, shrink, 1); p[:, :2] *= shrink
    lo = np.min([p.min(0) for _, p in objs], 0); hi = np.max([p.max(0) for _, p in objs], 0); tall = hi[2]; print('TREE', letter, lo, hi)
    cam.data.ortho_scale = tall * 1.02; print('HALF', max(-lo[0], hi[0], -lo[1], hi[1]) / tall)
    for k in range(8):
        t = k * math.pi / 4; way = Vector((math.cos(t), -math.sin(t), .12)).normalized()   # from the tree towards the viewer; k counts from +x towards downhill
        cam.location = Vector((0, 0, tall * .5)) + way * 60; cam.rotation_euler = way.to_track_quat('Z', 'Y').to_euler()
        S.render.filepath = f'{out}/{letter}{k}.png'; bpy.ops.render.render(write_still=True)
    for o, _ in objs: bpy.data.objects.remove(o)
