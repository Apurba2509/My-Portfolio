# Paints the flat hero's iris pictures (public/img/avatar/iris-*.webp) with the same recipe as
# paintIris() in src/lib/world/shaders.js, so the flat and 3D portraits have identical eyes.
# Run it after changing that function: python scripts/bake-iris.py (needs numpy and pillow).
import numpy as np
from PIL import Image

SIZE, OVER = 192, 3
PUPIL = 0.565


def hash2(x, y):
    q = np.stack([x, y, x]) * 0.1031
    q -= np.floor(q)
    q += (q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33))
    v = (q[0] + q[1]) * q[2]
    return v - np.floor(v)


def noise(x, y):
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    top = hash2(ix, iy) * (1 - fx) + hash2(ix + 1, iy) * fx
    low = hash2(ix, iy + 1) * (1 - fx) + hash2(ix + 1, iy + 1) * fx
    return top * (1 - fy) + low * fy


def ramp(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = np.asarray(a, float), np.asarray(b, float)
    return a * (1 - t[..., None]) + b * t[..., None]


n = SIZE * OVER
y, x = (np.mgrid[0:n, 0:n] + 0.5) / n * 2 - 1
d = np.hypot(x, y)
rx, ry = x / np.maximum(d, 1e-4), y / np.maximum(d, 1e-4)
streaks = noise(rx * 34 + d * 1.2, ry * 34 + d * 1.2) * 0.5 + noise(rx * 78 - d * 2, ry * 78 - d * 2) * 0.32 + noise(rx * 150 + d * 3, ry * 150 + d * 3) * 0.18
low = ramp(-0.85, 0.75, y)
color = mix([0.215, 0.118, 0.090], [0.655, 0.420, 0.130], low * low)
color = mix(color, [0.300, 0.150, 0.075], ramp(0.62, 1.0, d) * low * 0.8)
s = ramp(0.52, 0.68, d) * (0.45 + 0.55 * low)
color *= (0.80 + 0.40 * (0.5 * (1 - s) + streaks * s))[..., None]
color *= (1 - 0.66 * ramp(0.86, 1.0, d))[..., None]
sky = ramp(0.03, -0.05, y) * ramp(-0.62, -0.05, y)
color = mix(color, mix([0.012, 0.022, 0.014], [0.075, 0.085, 0.115], sky), ramp(PUPIL + 0.022, PUPIL - 0.022, d))
color = mix(color, [0.985] * 3, ramp(0.200, 0.150, np.hypot(x - 0.43, y + 0.40)) * 0.96)
alpha = ramp(1.0, 1.0 - 2.5 / SIZE, d)
rgba = (np.clip(np.dstack([color, alpha]), 0, 1) * 255).round().astype(np.uint8)
image = Image.fromarray(rgba, "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
for name in ("left", "right"):
    image.save(f"public/img/avatar/iris-{name}.webp", "WEBP", quality=92, method=6, exact=True)
