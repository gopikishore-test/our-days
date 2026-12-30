"""Generates the app icons (a heart on a pink-to-peach gradient) with no third-party libraries."""
import struct, zlib, os, sys

def png(path, w, h, rows):
    raw = b''.join(b'\x00' + bytes(r) for r in rows)
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

def inside(x, y):  # classic heart curve
    return (x*x + y*y - 1) ** 3 - x*x * y**3 <= 0

def render(size, frac, bg, fg):
    """bg: None (transparent) or ((r,g,b),(r,g,b)) diagonal gradient; fg: (r,g,b). frac = heart width / canvas."""
    H = 1.14 / frac                       # half-extent of the coordinate window
    ss = 2 if size > 300 else 3           # supersampling for smooth edges
    rows = []
    # heart bounding box in pixels, to skip the empty area quickly
    lo = int(size * (0.5 - frac / 2 - 0.02)); hi = int(size * (0.5 + frac / 2 + 0.02)) + 1
    for py in range(size):
        row = bytearray()
        for px in range(size):
            if bg:
                t = (px + py) / (2 * size)
                br = [round(bg[0][i] + (bg[1][i] - bg[0][i]) * t) for i in range(3)]; ba = 255
            else:
                br = [0, 0, 0]; ba = 0
            cov = 0.0
            if lo <= px <= hi and lo <= py <= hi:
                n = 0
                for sy in range(ss):
                    for sx in range(ss):
                        x = ((px + (sx + .5) / ss) / size - .5) * 2 * H
                        y = -(((py + (sy + .5) / ss) / size - .5) * 2 * H) + 0.125
                        n += inside(x, y)
                cov = n / (ss * ss)
            if cov == 0:
                row += bytes((*br, ba))
            elif bg:
                row += bytes((*[round(br[i] * (1 - cov) + fg[i] * cov) for i in range(3)], 255))
            else:
                row += bytes((*fg, round(255 * cov)))
        rows.append(row)
    return rows

PINK, PEACH, WHITE = (232, 93, 117), (255, 184, 140), (255, 255, 255)
out = os.path.join(os.path.dirname(__file__), '..', 'assets')
jobs = [
    ('icon.png', 1024, 0.58, (PINK, PEACH), WHITE),          # app icon
    ('adaptive-icon.png', 1024, 0.40, None, WHITE),          # Android foreground (safe zone), bg colour set in app.json
    ('splash-icon.png', 512, 0.70, None, PINK),
    ('favicon.png', 64, 0.62, (PINK, PEACH), WHITE),
    ('web/icon-192.png', 192, 0.58, (PINK, PEACH), WHITE),
    ('web/icon-512.png', 512, 0.58, (PINK, PEACH), WHITE),
    ('web/apple-touch-icon.png', 180, 0.58, (PINK, PEACH), WHITE),  # iOS rounds the corners itself
]
for name, size, frac, bg, fg in jobs:
    png(os.path.join(out, name), size, size, render(size, frac, bg, fg))
    print('wrote', name)
