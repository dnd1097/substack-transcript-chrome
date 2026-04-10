"""
Generates PNG icons for the Chrome extension.
No external dependencies — uses only Python built-ins (struct, zlib).
Produces a Substack-orange rounded square with a white S letterform.
"""
import struct, zlib, math

ORANGE = (255, 103, 25)   # #FF6719 — Substack brand orange
WHITE  = (255, 255, 255)


def make_icon(size):
    radius = round(size * 0.22)   # corner radius

    # --- build pixel grid ---
    grid = []
    for y in range(size):
        row = []
        for x in range(size):
            alpha = _corner_alpha(x, y, size, radius)
            if alpha == 0:
                row.append((0, 0, 0, 0))
            else:
                # draw the S letterform on top
                if _is_s(x, y, size):
                    row.append((*WHITE, alpha))
                else:
                    row.append((*ORANGE, alpha))
        grid.append(row)

    return _encode_png(size, size, grid)


def _corner_alpha(x, y, size, r):
    """Returns 255 inside the rounded rect, 0 outside (hard edge)."""
    cx, cy = x + 0.5, y + 0.5
    if cx < r and cy < r:
        return 255 if math.hypot(cx - r, cy - r) <= r else 0
    if cx > size - r and cy < r:
        return 255 if math.hypot(cx - (size - r), cy - r) <= r else 0
    if cx < r and cy > size - r:
        return 255 if math.hypot(cx - r, cy - (size - r)) <= r else 0
    if cx > size - r and cy > size - r:
        return 255 if math.hypot(cx - (size - r), cy - (size - r)) <= r else 0
    return 255


def _is_s(x, y, size):
    """True if (x,y) should be drawn white (the S shape)."""
    if size < 24:
        return False   # too small — plain orange square

    # Normalise to 0..1
    nx = (x + 0.5) / size
    ny = (y + 0.5) / size

    # S bounding box: horizontal 22–78%, vertical 15–85%
    lx, rx = 0.22, 0.78
    ty, by = 0.15, 0.85
    if not (lx <= nx <= rx and ty <= ny <= by):
        return False

    # Three horizontal bars (top, mid, bot) each ~16% tall, with gaps between
    bar_h = 0.155
    gap   = (by - ty - 3 * bar_h) / 2   # gap between bars

    top_y0, top_y1 = ty, ty + bar_h
    mid_y0, mid_y1 = ty + bar_h + gap, ty + 2 * bar_h + gap
    bot_y0, bot_y1 = by - bar_h, by

    in_top = top_y0 <= ny <= top_y1
    in_mid = mid_y0 <= ny <= mid_y1
    in_bot = bot_y0 <= ny <= bot_y1

    if in_top:
        return True   # full-width top bar
    if in_mid:
        return True   # full-width middle bar
    if in_bot:
        return True   # full-width bottom bar

    # Left vertical: connects mid→top on left side
    if top_y1 < ny < mid_y0 and nx <= lx + 0.18:
        return True
    # Right vertical: connects mid→bot on right side
    if mid_y1 < ny < bot_y0 and nx >= rx - 0.18:
        return True

    return False


# ── PNG encoder ──────────────────────────────────────────────────────────────

def _chunk(tag, data):
    payload = tag + data
    return struct.pack('>I', len(data)) + payload + struct.pack('>I', zlib.crc32(payload) & 0xffffffff)


def _encode_png(w, h, pixels):
    sig  = b'\x89PNG\r\n\x1a\n'
    ihdr = _chunk(b'IHDR', struct.pack('>II', w, h) + bytes([8, 6, 0, 0, 0]))  # 8-bit RGBA

    raw = bytearray()
    for row in pixels:
        raw += b'\x00'   # filter: None
        for r, g, b, a in row:
            raw += bytes([r, g, b, a])

    idat = _chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    iend = _chunk(b'IEND', b'')
    return sig + ihdr + idat + iend


if __name__ == '__main__':
    import os
    out_dir = os.path.dirname(os.path.abspath(__file__))
    for size in [16, 32, 48, 128]:
        path = os.path.join(out_dir, f'icon-{size}.png')
        with open(path, 'wb') as f:
            f.write(make_icon(size))
        print(f'  created {path}')
