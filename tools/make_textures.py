"""Generate the cave surface maps: tileable limestone wall and floor.

Everything is periodic (FFT noise, wrapped Worley cells, wrapped domain warps), so the tiles have no seam.
Run: python3 tools/make_textures.py   (numpy, scipy, Pillow)
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N = 1024
OUT = Path(__file__).resolve().parent.parent / "assets"
GRID_Y, GRID_X = np.mgrid[0:N, 0:N].astype(np.float32) / N
rng = np.random.default_rng(20261222)


def unit(a):
    low, high = np.percentile(a, [0.3, 99.7])
    return np.clip((a - low) / (high - low), 0, 1)


def noise(beta, low=1, high=N // 2):
    """Spectral noise with a 1/f^beta falloff, limited to a band of frequencies; mean 0, deviation 1."""
    fy = np.fft.fftfreq(N)[:, None] * N
    fx = np.fft.rfftfreq(N)[None, :] * N
    f = np.hypot(fx, fy)
    f[0, 0] = 1
    amplitude = f ** (-beta) * (1 - np.exp(-((f / low) ** 4))) * np.exp(-((f / high) ** 4))
    amplitude[0, 0] = 0
    field = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((N, N))) * amplitude, s=(N, N))
    return (field / field.std()).astype(np.float32)


def blur(a, sigma):
    return gaussian_filter(a, sigma, mode="wrap")


def smooth(a, low, high):
    t = np.clip((a - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def cells(count, warp):
    """Wrapped Worley cells on warped coordinates: distance to first and second point, id, offset from centre."""
    points = rng.random((count, 2))
    x = (GRID_X + warp[0]) % 1
    y = (GRID_Y + warp[1]) % 1
    distance, index = cKDTree(points, boxsize=1).query(np.stack([x.ravel(), y.ravel()], 1), k=2, workers=-1)
    f1, f2 = (distance[:, i].reshape(N, N).astype(np.float32) for i in (0, 1))
    first = index[:, 0].reshape(N, N)
    dx = (x - points[first, 0] + 0.5) % 1 - 0.5
    dy = (y - points[first, 1] + 0.5) % 1 - 0.5
    return f1, f2, first, dx.astype(np.float32), dy.astype(np.float32)


def broken_faces(count, warp, tilt):
    """Chipped stone: each cell is a flat face with its own height and tilt."""
    f1, f2, ident, dx, dy = cells(count, warp)
    level = rng.normal(0, 1, count)[ident]
    ax, ay = rng.normal(0, tilt, (2, count))
    return (level * 0.5 + (ax[ident] * dx + ay[ident] * dy) * np.sqrt(count)).astype(np.float32), (f2 - f1) * np.sqrt(count)


def rock():
    warp = [noise(2.2, 2, 60) * 0.022 + noise(1.6, 20, 200) * 0.0035 for _ in range(2)]
    lumps = noise(2.4, 2, 14)
    large, large_edge = broken_faces(26, warp, 1.1)
    medium, medium_edge = broken_faces(150, [w * 1.4 for w in warp], 1.2)
    small, small_edge = broken_faces(900, [w * 1.8 for w in warp], 1.0)
    # Uneven bedding: ledges appear in some places only and never run straight.
    bed = (GRID_Y * 3 + noise(2.3, 1, 12) * 0.9 + noise(1.5, 20, 160) * 0.035) % 1
    ledge = bed**1.6 * (1 - smooth(bed, 0.90, 1.0)) * smooth(noise(2.0, 1, 6), 0.0, 1.2)
    height = lumps * 0.55 + large * 0.55 + medium * 0.25 + small * 0.085 + ledge * 0.9
    height = blur(height, 1.6)
    fracture = 1 - smooth(large_edge + noise(1.5, 10, 120) * 0.03, 0.0, 0.10)
    hairline = (1 - smooth(medium_edge, 0.0, 0.055)) * smooth(noise(1.8, 3, 30), 0.1, 1.2)
    height -= fracture * 0.75 + hairline * 0.4
    pits = smooth(noise(0.7, 40, 150), 1.5, 2.8) * smooth(noise(2, 2, 10), -0.4, 1.0)
    height -= pits * 0.28
    height += noise(1.55, 12, 260) * 0.10 + noise(0.8, 90, 420) * 0.028

    height = unit(height)
    cavity = np.clip((blur(height, 14) - height) * 5, -1, 1)
    edge = np.clip((height - blur(height, 4)) * 14, 0, 1)
    tone = 0.335 + 0.045 * noise(2.2, 1, 10) + 0.03 * noise(1.4, 10, 200) + 0.022 * noise(0.4, 120, 500)
    tone += edge * 0.10 - np.clip(cavity, 0, 1) * 0.12 - fracture * 0.07 - hairline * 0.06 + large * 0.012
    ochre = smooth(noise(2.1, 1, 14), 0.5, 2.1) * 0.75
    rust = smooth(noise(1.9, 3, 60), 1.2, 3.0) * 0.38
    grey = smooth(noise(2.1, 1, 12), 0.2, 1.8)
    calcite = smooth(noise(2.0, 3, 50) + edge * 0.7, 1.5, 2.8)
    return height, colour(tone, ochre, rust, grey, calcite)


def pebbles(height, tint, count, radius, where, lift):
    """Scatter rounded stones where the map allows it. Each one is a flattened, slightly angular dome."""
    placed = 0
    for _ in range(count * 6):
        if placed >= count:
            break
        cx, cy = rng.random(2)
        if where[int(cy * N) % N, int(cx * N) % N] < rng.random():
            continue
        r = radius * rng.uniform(0.6, 1.5)
        reach = int(r * 1.5) + 2
        yy, xx = np.mgrid[-reach : reach + 1, -reach : reach + 1].astype(np.float32)
        angle, squash = rng.uniform(0, np.pi), rng.uniform(0.62, 0.95)
        u = (xx * np.cos(angle) + yy * np.sin(angle)) / r
        v = (-xx * np.sin(angle) + yy * np.cos(angle)) / (r * squash)
        theta = np.arctan2(v, u)
        wobble = 1 + 0.09 * np.sin(theta * 3 + rng.uniform(0, 6)) + 0.06 * np.sin(theta * 5 + rng.uniform(0, 6))
        d = np.hypot(u, v) / wobble
        dome = np.sqrt(np.clip(1 - d**2.4, 0, 1)) * lift * r
        rows = (np.arange(-reach, reach + 1) + int(cy * N)) % N
        cols = (np.arange(-reach, reach + 1) + int(cx * N)) % N
        area = np.ix_(rows, cols)
        inside = d < 1
        ground = height[area]
        base = float(np.median(ground))
        height[area] = np.where(inside, np.maximum(ground, base + dome - 0.15 * lift * r), ground - np.clip(1.35 - d, 0, 0.35) * 0.35 * lift * r)
        shade = rng.normal(0, 0.05)
        tint[area] = np.where(inside, shade, tint[area])
        placed += 1


def floor():
    warp = [noise(2.1, 2, 50) * 0.02 + noise(1.5, 20, 200) * 0.0028 for _ in range(2)]
    # Slabs of very different size: small cells live only inside some of the large ones.
    slab, slab_edge = broken_faces(15, warp, 0.30)
    piece, piece_edge = broken_faces(95, [w * 1.3 for w in warp], 0.38)
    shattered = smooth(noise(2.1, 1, 6), 0.0, 0.9)
    dish = noise(2.5, 2, 12)
    height = slab * 0.30 + piece * 0.22 * shattered + dish * 0.42 + noise(1.7, 8, 160) * 0.10
    width = 0.07 + 0.05 * noise(1.8, 2, 30)
    joint = 1 - smooth(slab_edge, width * 0.15, np.clip(width, 0.03, 0.2) * 1.5)
    small_joint = (1 - smooth(piece_edge, 0.0, 0.09)) * shattered
    worn = np.clip(1 - slab_edge / 0.5, 0, 1) ** 2
    height -= joint * 0.55 + small_joint * 0.32 + worn * 0.16
    height = blur(height, 1.3) + noise(1.0, 60, 380) * 0.022
    hollow = smooth(blur(joint * 1.2 + small_joint * 0.5, 7) * 1.7 - dish * 0.22 + noise(1.8, 3, 30) * 0.12, 0.22, 0.75)
    height -= hollow * 0.06
    tint = np.zeros((N, N), np.float32)
    gather = np.clip(hollow, 0, 1)
    pebbles(height, tint, 5200, 2.6, gather * 0.9 + 0.012, 0.020)
    pebbles(height, tint, 900, 5.5, gather * 0.8 + 0.012, 0.018)
    pebbles(height, tint, 120, 11, gather * 0.7 + 0.02, 0.015)
    pebbles(height, tint, 12, 21, gather * 0.6 + 0.05, 0.011)

    height = unit(height)
    cavity = np.clip((blur(height, 10) - height) * 5, -1, 1)
    edge = np.clip((height - blur(height, 3.5)) * 12, 0, 1)
    tone = 0.315 + 0.04 * noise(2.2, 1, 10) + 0.025 * noise(1.4, 10, 200) + 0.018 * noise(0.4, 120, 500)
    tone += slab * 0.012 + edge * 0.07 - np.clip(cavity, 0, 1) * 0.12 - joint * 0.05 - hollow * 0.035 + tint
    ochre = smooth(noise(2.2, 1, 10), 0.4, 2.0) * 0.6 + hollow * 0.25
    rust = smooth(noise(2.0, 3, 60), 1.4, 3.2) * 0.3
    grey = smooth(noise(2.1, 1, 12), 0.0, 1.6)
    calcite = smooth(noise(2.2, 2, 40) - hollow, 1.5, 2.7) * 0.8
    return height, colour(tone, ochre, rust, grey, calcite)


def colour(tone, ochre, rust, grey, calcite):
    """Mix mineral colours by mask. `tone` is linear reflectance times two."""
    base = np.array([1.05, 0.985, 0.90])
    mix = lambda a, b, m: a * (1 - m[..., None]) + np.array(b) * m[..., None]
    hue = mix(np.broadcast_to(base, (N, N, 3)), [1.17, 0.98, 0.74], ochre)
    hue = mix(hue, [1.28, 0.88, 0.66], rust)
    hue = mix(hue, [1.00, 0.995, 0.965], grey * 0.7)
    value = np.clip(tone + calcite * 0.14, 0.05, 0.8)
    return np.clip(hue * value[..., None], 0, 1)


def normals(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    length = np.sqrt(dx * dx + dy * dy + 1)
    return -dx / length, -dy / length, 1 / length


def save(name, height, srgb, strength):
    nx, ny, _ = normals(height, strength)
    detail = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, height], -1)
    for kind, data in (("color", srgb), ("detail", detail)):
        path = OUT / f"{name}-{kind}.webp"
        Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=84, method=6)
        print(f"{path.name}: {path.stat().st_size // 1024} KB, mean {data.mean():.3f}")


def preview(maps):
    """Light each 2x2 tile with one low, warm lamp so a person can judge the material."""
    panels = []
    for height, srgb, strength in maps:
        h = np.tile(height, (2, 2))[::2, ::2]
        c = np.tile(srgb, (2, 2, 1))[::2, ::2] ** 2.2
        nx, ny, nz = (np.tile(a, (2, 2))[::2, ::2] for a in normals(height, strength))
        y, x = np.mgrid[0:N, 0:N] / N
        lx, ly, lz = 0.35 - x, 0.4 - y, 0.22
        r = np.sqrt(lx * lx + ly * ly + lz * lz)
        diffuse = np.clip((nx * lx + ny * ly + nz * lz) / r, 0, 1) / (0.25 + r * r * 4)
        half = np.clip((nx * lx / r + ny * ly / r + nz * (lz / r + 1)) / np.sqrt((lx / r) ** 2 + (ly / r) ** 2 + (lz / r + 1) ** 2), 0, 1)
        lit = c * diffuse[..., None] * 2.6 + (half**70 * diffuse * 0.10 * (1.2 - h))[..., None]
        lit = lit * np.array([1.0, 0.86, 0.68])
        panels.append(np.clip(lit * 2.51 * lit / (lit * 2.43 * lit + 0.59 * lit + 0.14) + lit * 0.3, 0, 1) ** (1 / 2.2))
    Image.fromarray((np.concatenate(panels, 1) * 255).astype(np.uint8)).save(OUT / "preview.png")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    rock_height, rock_colour = rock()
    floor_height, floor_colour = floor()
    save("rock", rock_height, rock_colour, 24)
    save("floor", floor_height, floor_colour, 22)
    preview([(rock_height, rock_colour, 24), (floor_height, floor_colour, 22)])
