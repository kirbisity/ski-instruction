"""Make the 3D models smaller to download: drop texture coordinates where no picture uses them, keep normals in 16 bits.
Run: python art/slim.py MODEL.glb ...   (writes each file in place; running it twice changes nothing)"""
import json, struct, sys, numpy as np
KIND = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
for path in sys.argv[1:]:
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; g = json.loads(raw[20:20 + n]); data = raw[28 + n:]
    def read(a):
        v = g['bufferViews'][a['bufferView']]; w = WIDE[a['type']]; t = np.dtype(KIND[a['componentType']]); at = v.get('byteOffset', 0) + a.get('byteOffset', 0); step = v.get('byteStride') or t.itemsize * w
        return np.ndarray((a['count'], w), t, data, at, (step, t.itemsize)).copy()
    pictured = {i for i, m in enumerate(g.get('materials', [])) if 'exture"' in json.dumps(m)}
    normals = set(); wanted = set()
    for m in g['meshes']:
        for p in m['primitives']:
            if p.get('material') not in pictured: [p['attributes'].pop(k) for k in list(p['attributes']) if k.startswith('TEXCOORD')]
            normals.add(p['attributes'].get('NORMAL')); wanted |= set(p['attributes'].values()) | {p.get('indices')}
    wanted |= {s.get('inverseBindMatrices') for s in g.get('skins', [])}; [g.pop(k, None) for k in ['animations']]; wanted.discard(None); order = sorted(wanted); new = {a: i for i, a in enumerate(order)}
    out = bytearray(); views = []; accessors = []
    def put(b, **more):
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(b), **more}); out.extend(b); return len(views) - 1
    for i in order:
        a = dict(g['accessors'][i]); x = read(a); a.pop('byteOffset', None)
        if i in normals:
            if a['componentType'] == 5126: x = np.round(np.clip(x, -1, 1) * 32767).astype('<i2')
            a.update(componentType=5122, normalized=True); a.pop('min', None); a.pop('max', None); x = np.hstack([x, np.zeros((len(x), 1), '<i2')]); a['bufferView'] = put(x.tobytes(), byteStride=8)
        else: a['bufferView'] = put(x.tobytes())
        accessors.append(a)
    for im in g.get('images', []):
        if 'bufferView' in im: v = g['bufferViews'][im['bufferView']]; im['bufferView'] = put(data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    for m in g['meshes']:
        for p in m['primitives']:
            p['attributes'] = {k: new[v] for k, v in p['attributes'].items()}
            if 'indices' in p: p['indices'] = new[p['indices']]
    for s in g.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = new[s['inverseBindMatrices']]
    while len(out) % 4: out.append(0)
    g.update(accessors=accessors, bufferViews=views, buffers=[{'byteLength': len(out)}])
    for k in ['extensionsUsed', 'extensionsRequired']: g[k] = sorted(set(g.get(k, [])) | {'KHR_mesh_quantization'})
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(out)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(path.split('/')[-1], len(raw), '->', 28 + len(j) + len(out))
