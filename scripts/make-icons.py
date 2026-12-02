"""Generates icons/icon{16,32,48,128}.png (prism play mark) with no dependencies."""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"
SS = 6  # supersampling per axis

BG = (17, 17, 19)
INK = (237, 237, 239)
SPECTRUM = [(229, 72, 77), (245, 165, 36), (48, 164, 108), (62, 99, 221), (142, 78, 198)]

# Play triangle that works as a prism: rays from the tip split it into
# a white half (incoming light) and a spectral half (dispersed light).
TOP, BOT, TIP = (0.31, 0.22), (0.31, 0.78), (0.81, 0.50)
SPLIT = 0.46


def round_rect(x, y, r):
    cx = min(max(x, r), 1 - r)
    cy = min(max(y, r), 1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def seg_dist(p, a, b):
    ax, ay = a
    bx, by = b
    px, py = p
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def in_tri(p, a, b, c):
    def s(p1, p2, p3):
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])
    d1, d2, d3 = s(p, a, b), s(p, b, c), s(p, c, a)
    return not ((d1 < 0 or d2 < 0 or d3 < 0) and (d1 > 0 or d2 > 0 or d3 > 0))


def spectrum_at(t):
    t = min(max(t, 0.0), 0.9999) * (len(SPECTRUM) - 1)
    i = int(t)
    f = t - i
    a, b = SPECTRUM[i], SPECTRUM[i + 1]
    return tuple(round(a[k] + (b[k] - a[k]) * f) for k in range(3))


def pixel(x, y, size):
    if not round_rect(x, y, 0.2):
        return None
    p = (x, y)
    if not in_tri(p, TOP, BOT, TIP):
        return BG
    # where the ray from the tip through p meets the left edge (0 = top, 1 = bottom)
    k = (TIP[0] - TOP[0]) / max(TIP[0] - x, 1e-6)
    ly = TIP[1] + (y - TIP[1]) * k
    t = (ly - TOP[1]) / (BOT[1] - TOP[1])
    if t < SPLIT:
        return INK
    return spectrum_at((t - SPLIT) / (1 - SPLIT))


def render(size):
    n = size * SS
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    c = pixel((px * SS + sx + 0.5) / n, (py * SS + sy + 0.5) / n, size)
                    if c:
                        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; acc[3] += 1
            a = acc[3]
            row += bytes([acc[0] // a, acc[1] // a, acc[2] // a, 255 * a // (SS * SS)] if a else [0, 0, 0, 0])
        rows.append(bytes(row))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for s in (16, 32, 48, 128):
        (OUT / f"icon{s}.png").write_bytes(render(s))
    print("ok")
