"""Make the sky and mountains behind every scene, and the small light map that lights it.
Run: uvx --with numpy --with scipy --with pillow python art/panorama.py SKY.hdr OUT_FOLDER
SKY is Poly Haven's kloofendal_43d_clear_puresky (CC0). The mountains are invented: ridged noise, worn down, then seen from a slope."""
import sys, numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from PIL import Image
sky_file, out = sys.argv[1:3]; QUICK = len(sys.argv) > 3
SUN_H, SUN_A = np.radians(19), np.radians(62)
TURN = np.radians(-135)   # which way we look out over the land: the sharp peaks stand down the hill
W, TOP, LOW = 2048 if QUICK else 4096, 90, -40; H = int(W * (TOP - LOW) / 360)

def read_hdr(path):
    b = open(path, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); h, w = [int(x) for x in b[i:j].split()[1::2]]; d = np.frombuffer(b, np.uint8)[j + 1:]
    img = np.empty((h, 4, w), np.uint8); at = 0; raw = d
    for y in range(h):
        at += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(raw[at]); at += 1
                if n > 128: img[y, c, x:x + n - 128] = raw[at]; at += 1; x += n - 128
                else: img[y, c, x:x + n] = raw[at:at + n]; at += n; x += n
    img = img.transpose(0, 2, 1); return img[..., :3].astype(np.float32) * np.exp2(img[..., 3:].astype(np.float32) - 136)

def write_hdr(path, a):
    m = a.max(2); e = np.ceil(np.log2(np.maximum(m, 1e-9))); q = np.clip(a * (256 / np.exp2(e))[..., None], 0, 255).astype(np.uint8)
    with open(path, 'wb') as f: f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {a.shape[0]} +X {a.shape[1]}\n'.encode()); f.write(np.dstack([q, (e + 128).astype(np.uint8)]).tobytes())

# ---- sky
sky = read_hdr(sky_file); h, w = sky.shape[:2]
small = sky[:h // 2, :].reshape(h // 16, 8, w // 8, 8, 3).mean((1, 3)); lum = small.sum(2); sy, sx = np.unravel_index(gaussian_filter(lum, 2, mode='wrap').argmax(), lum.shape)
print('sun in photo: turn', (sx / lum.shape[1] - .5) * 360, 'height', 90 - sy / lum.shape[0] * 90)
sky = np.roll(sky, int(round(((SUN_A / 2 / np.pi + .5) - sx / lum.shape[1]) * w)), 1)
# light map: half sky, half sunlit snow; the sun itself is a lamp in the scene
env = sky.reshape(h // 16, 16, w // 16, 16, 3).mean((1, 3)); env = np.minimum(env, 6.0); n = env.shape[0] // 2
row = np.cos(np.radians((np.arange(n) + .5) / n * 90 - 90 + 90)); el = np.radians(90 - (np.arange(n) + .5) / n * 90)
flux = (env[:n] * (np.sin(el) * np.cos(el))[:, None, None]).sum((0, 1)) / (np.sin(el) * np.cos(el)).sum() / env.shape[1]
env *= np.array([.62, .8, 1.08]) / flux * .5            # clear mountain daylight, level set here
env[n:] = np.array([1.0, .99, .98]) * 1.0
write_hdr(f'{out}/light.hdr', env.astype(np.float32)); print('light', env.shape, flux)

# the photo's own sun stands higher than ours: paint clear sky over it before adding ours
up_, turn_ = np.radians(90 - (np.arange(h) + .5) / h * 180), ((np.arange(w) + .5) / w - .5) * 2 * np.pi; high = np.radians(90 - sy / lum.shape[0] * 90)
gap = np.degrees(np.arccos(np.clip(np.sin(up_)[:, None] * np.sin(high) + np.cos(up_)[:, None] * np.cos(high) * np.cos(turn_ - SUN_A)[None], -1, 1))); ring = np.median(sky[(gap > 17) & (gap < 20)], 0)
mask = np.clip((19 - gap) / 9, 0, 1)[..., None]; mask = mask * mask * (3 - 2 * mask); sky = np.minimum(sky, 4) * (1 - mask) + ring * mask
el = np.radians(TOP - (np.arange(H) + .5) / H * (TOP - LOW)); az = ((np.arange(W) + .5) / W - .5) * 2 * np.pi
yy = np.clip((90 - np.degrees(el)) / 180 * h, 0, h / 2 - 3); xx = (np.arange(W) + .5) / W * w
pic = np.stack([map_coordinates(sky[..., c], np.meshgrid(yy, xx, indexing='ij'), order=1, mode='grid-wrap') for c in range(3)], 2)
pic = 1 - np.exp(-pic * .95); lum = pic @ np.array([.21, .72, .07])          # soft shoulder for the bright part
ramp = [.06, .13, .27, .50, .80, 1]; tint = np.array([[.016, .078, .29], [.034, .145, .44], [.13, .33, .65], [.42, .60, .82], [.90, .93, .95], [1, .985, .94]])
pic = lum = np.where(lum > .2, .2 + (lum - .2) * .30, lum)       # keep the bright part of the sky small
pic = np.stack([np.interp(lum, ramp, tint[:, c]) for c in range(3)], 2)      # thin, dry mountain air: a deep blue that pales towards the sun
k = np.exp(-np.clip(np.degrees(el), 0, 90) / 6)[:, None, None] * .5; pic = pic * (1 - k) + np.array([.50, .68, .88]) * k
near = np.degrees(np.arccos(np.clip(np.sin(el)[:, None] * np.sin(SUN_H) + np.cos(el)[:, None] * np.cos(SUN_H) * np.cos(az - SUN_A)[None], -1, 1)))[..., None]
pic = pic + (1 - np.clip(pic, 0, 1)) * np.clip(1.3 * np.exp(-(near / 2.6) ** 2) + .60 * np.exp(-near / 4) + .20 * np.exp(-near / 13), 0, 1) * np.array([1, .95, .84])

# ---- land: 48 km square
rng = np.random.default_rng(11); N = 2048 if QUICK else 3072; SIZE = 48000.; cell = SIZE / N
def noise(f, seed):
    r = np.random.default_rng(seed); g = r.standard_normal((f + 3, f + 3)); return zoom(g, (N / f), order=3)[:N, :N]
def warp(a, dx, dy): i, j = np.indices(a.shape, dtype=np.float32); return map_coordinates(a, [i + dy, j + dx], order=1, mode='reflect')
base = np.zeros((N, N), np.float32); weight = np.ones((N, N), np.float32); amp = 1.
for o, f in enumerate([5, 11, 23, 47, 95, 190, 380, 760]):
    r = 1 - np.abs(noise(f, 40 + o)) * 1.25; r = np.clip(r, 0, 1) ** 1.6
    base += amp * r * weight; weight = np.clip(.18 + r * 1.25 * weight, 0, 1); amp *= .5
base = warp(base, noise(20, 91) * N / 160, noise(20, 92) * N / 160)
c = (np.arange(N) - N / 2 + .5) * cell; X, Z = np.meshgrid(c, c); R = np.hypot(X, Z)
b = (base - np.percentile(base, 2)) / (np.percentile(base, 99.8) - np.percentile(base, 2)); b = np.clip(b, 0, 1.2)
land = 250 + b * 2750 * (1 - .8 * np.exp(-(R / 4300) ** 2))
# wear: move loose snow and rock off slopes that are too steep
for _ in range(60):
    for ax in (0, 1):
        d = np.diff(land, axis=ax); over = np.sign(d) * np.maximum(np.abs(d) - cell * 1.25, 0) * .22
        z = [(0, 0), (0, 0)]; z[ax] = (0, 1); land = land + np.pad(over, z); z[ax] = (1, 0); land = land - np.pad(over, z)
land = land.astype(np.float32); eye = 1250.
gz, gx = np.gradient(land, cell); 
fine = noise(150, 7) * 7 + noise(380, 9) * 2.2 + noise(900, 8) * 1.3; fz, fx = np.gradient(fine, cell); nx, nz = -(gx + fx), -(gz + fz); L = np.sqrt(nx * nx + nz * nz + 1)
s = np.array([np.cos(SUN_H) * np.cos(SUN_A + TURN), np.sin(SUN_H), np.cos(SUN_H) * np.sin(SUN_A + TURN)])
shade = np.ones((N, N), np.float32); ii, jj = np.indices((N, N), dtype=np.float32)
for step in np.geomspace(1.5, 190, 34):
    up = map_coordinates(land, [ii + s[2] * step / np.cos(SUN_H), jj + s[0] * step / np.cos(SUN_H)], order=1, mode='nearest')
    shade = np.minimum(shade, np.clip(1 - (up - land - np.tan(SUN_H) * step * cell) / (12 + step * .8), 0, 1))
steep = np.sqrt(gx ** 2 + gz ** 2); rough = noise(1024, 5) * .13 + noise(384, 6) * .17 + noise(120, 15) * .10
rock = np.clip((steep + rough - .52) / .16, 0, 1); wood = np.clip((430 + noise(96, 3) * 90 - land) / 260, 0, 1) * np.clip((1.2 - steep) / .3, 0, 1) * np.clip(1.0 + noise(60, 14) * .5 + noise(300, 13) * .22, 0, 1)
col = np.array([.90, .92, .95]) * np.ones((N, N, 1)); col = col * (1 - rock[..., None]) + np.array([.25, .19, .145]) * (1 + rough[..., None] * 1.6) * rock[..., None]
lit = np.clip((nx * s[0] + s[1] + nz * s[2]) / L, 0, 1) * shade; open_ = .55 + .45 / L
col = col * (lit[..., None] * np.array([1.0, .90, .76]) * 1.25 + open_[..., None] * np.array([.17, .25, .40]))
dark = lit[..., None] * np.array([.030, .042, .034]) * 1.6 + open_[..., None] * np.array([.012, .020, .024])
# look out: along each bearing find what is highest
dist = np.geomspace(700, 23500, 2200); SS = 1
for x0 in range(0, W, 256):
    a = az[x0:x0 + 256] + TURN; px = np.cos(a)[None] * dist[:, None] / cell + N / 2; pz = np.sin(a)[None] * dist[:, None] / cell + N / 2
    hgt = map_coordinates(land, [pz, px], order=1); ang = np.arctan2(hgt - eye - dist[:, None] ** 2 / 1.27e7, dist[:, None]); tops = np.maximum.accumulate(ang, 0)
    c3 = np.stack([map_coordinates(col[..., c].astype(np.float32), [pz, px], order=1) for c in range(3)], 2)
    # single trees: more of them where the wood is thick
    gx_, gz_ = np.floor(px * cell / 7), np.floor(pz * cell / 7); speck = np.abs(np.sin(gx_ * 12.9898 + gz_ * 78.233) * 43758.5453) % 1
    t3 = map_coordinates(wood.astype(np.float32), [pz, px], order=1); cover = np.clip((t3 * 1.5 - speck * .5) / .5, 0, 1); cover = cover * .8 + .2 * t3
    d3 = np.stack([map_coordinates(dark[..., c].astype(np.float32), [pz, px], order=1) for c in range(3)], 2) * (.6 + .8 * speck[..., None])
    c3 = c3 * (1 - cover[..., None]) + d3 * cover[..., None]
    far = 1 - np.exp(-(dist[:, None, None] / 19000) * np.array([.85, 1.0, 1.35]))
    c3 = c3 * (1 - far) + np.array([.55, .70, .92]) * far
    for i in range(len(a)):
        idx = np.searchsorted(tops[:, i], el, 'left'); hit = idx < len(dist); half = np.clip((tops[-1, i] - el) / (np.pi * 2 / W) + .5, 0, 1)[:, None]
        v = c3[np.minimum(idx, len(dist) - 1), i]; pic[:, x0 + i] = pic[:, x0 + i] * (1 - half) + v * half
img = np.clip(pic, 0, 1); img = np.where(img < .0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - .055)
Image.fromarray((img * 255 + .5).astype(np.uint8)).save(f'{out}/sky.webp', quality=82, method=6); Image.fromarray((img * 255 + .5).astype(np.uint8)).save(f'{out}/sky.png')
