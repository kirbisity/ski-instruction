"""Join the 24 fir pictures into site/scene/firs.webp: eight sides across, three firs down. Run: python art/firs.py IN_FOLDER OUT.webp"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
W, H = 256, 512; sheet = np.zeros((H * 3, W * 8, 4), np.uint8)
for r, letter in enumerate('abc'):
    for k in range(8):
        a = np.array(Image.open(f'{sys.argv[1]}/{letter}{k}.png').convert('RGBA').resize((W, H), Image.LANCZOS))
        far, near = distance_transform_edt(a[..., 3] < 225, return_indices=True)   # fill the clear parts with the nearest colour, so edges don't darken
        mean = a[a[..., 3] > 225][:, :3].mean(0); a[..., :3] = a[near[0], near[1], :3]; a[far > 5, :3] = mean;   # plain colour further out: smaller file
        sheet[r * H:(r + 1) * H, k * W:(k + 1) * W] = a
Image.fromarray(sheet).save(sys.argv[2], quality=48, alpha_quality=40, method=6, exact=True)
