"""Generates icons/icon{16,32,48,128}.png with no dependencies."""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"
SS = 4  # supersampling


def inside_round_rect(x, y, r):
    cx = min(max(x, r), 1 - r)
    cy = min(max(y, r), 1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def inside_triangle(x, y, a, b, c):
    def s(p, q, r):
        return (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1])
    d1, d2, d3 = s((x, y), a, b), s((x, y), b, c), s((x, y), c, a)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def pixel(x, y):
    if not inside_round_rect(x, y, 0.22):
        return None
    t = y
    bg = (int(0x3B + (0x6E - 0x3B) * t), int(0x6F + (0x4B - 0x6F) * t), int(0xF5 + (0xE8 - 0xF5) * t))
    # play triangle
    if inside_triangle(x, y, (0.36, 0.22), (0.36, 0.62), (0.70, 0.42)):
        return (255, 255, 255)
    # seek bar with knob
    if 0.74 <= y <= 0.80 and 0.20 <= x <= 0.80:
        return (255, 255, 255) if x <= 0.58 else (170, 190, 250)
    if (x - 0.58) ** 2 + (y - 0.77) ** 2 <= 0.075 ** 2:
        return (255, 255, 255)
    return bg


def render(size):
    rows = []
    n = size * SS
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    c = pixel((px * SS + sx + 0.5) / n, (py * SS + sy + 0.5) / n)
                    if c:
                        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; acc[3] += 1
            k = SS * SS
            a = acc[3]
            row += bytes([acc[0] // a, acc[1] // a, acc[2] // a, 255 * a // k] if a else [0, 0, 0, 0])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for s in (16, 32, 48, 128):
        (OUT / f"icon{s}.png").write_bytes(render(s))
    print("ok")
