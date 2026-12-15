"""Pictures: built-in cartoon animals, cutting puppets out of photos, thumbnails, video frames."""
import os
import subprocess

import numpy as np
import skia
from PIL import Image

from . import text as T
from .stage import LINEAR, R, argb, rgb, WHITE, BLACK
from .tools import FFMPEG, NO_WINDOW


def parse_color(s, fallback):
    try:
        s = (s or '').strip().lstrip('#')
        if len(s) == 6:
            return skia.Color(int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), 255)
        if len(s) == 8:
            return skia.Color(int(s[2:4], 16), int(s[4:6], 16), int(s[6:8], 16), int(s[0:2], 16))
    except ValueError:
        pass
    return fallback


def load_image(path: str, max_side: int = 2400):
    """Any picture file to a skia Image (handles JPEG/PNG/WebP/HEIC-less formats via Pillow)."""
    im = Image.open(path)
    im.load()
    if max(im.size) > max_side:
        k = max_side / max(im.size)
        im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    im = im.convert('RGBA')
    raw = skia.Image.fromarray(np.asarray(im).copy(), colorType=skia.kRGBA_8888_ColorType)
    return to_fast(raw)


def to_fast(img):
    """Copies a picture into the screen's own pixel format (drawing it is then ~20x faster)."""
    surf = skia.Surface(img.width(), img.height())
    surf.getCanvas().clear(skia.ColorTRANSPARENT)
    surf.getCanvas().drawImage(img, 0, 0)
    return surf.makeImageSnapshot()


def save_png(img: skia.Image, path: str):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    img.save(path, skia.kPNG)


# ------------------------------------------------------------------ cutting puppets out of pictures
#
# 1. An AI cut-out model (rembg, runs on this PC, free) when it is installed: clean edges even when
#    the character and the background have similar colours.
# 2. Otherwise a colour flood-fill from the border, used only when the border is one plain colour.
# 3. If neither gives a clean, whole character, the picture becomes a framed "photo puppet", so a
#    character is never shown torn or half invisible.

_rembg = {'session': None, 'failed': False}
_rembg_lock = __import__('threading').Lock()
REMBG_MODEL = os.environ.get('MIA_CUTOUT_MODEL', 'isnet-general-use')


def _rembg_cut(im: Image.Image):
    if _rembg['failed']:
        return None
    try:
        with _rembg_lock:
            from rembg import new_session, remove
            if _rembg['session'] is None:
                _rembg['session'] = new_session(REMBG_MODEL)
            return remove(im, session=_rembg['session']).convert('RGBA')
    except Exception:  # noqa: BLE001 - not installed / no model: use the simple method
        _rembg['failed'] = True
        return None


def _hide_watermark(im: Image.Image) -> Image.Image:
    """The free AI picture service writes a small name in the bottom-right corner: paint it over."""
    a = np.asarray(im.convert('RGB')).copy()
    h, w = a.shape[:2]
    y0, x0 = int(h * 0.94), int(w * 0.62)
    ref = np.median(np.concatenate([a[y0 - 4:y0, x0:].reshape(-1, 3), a[y0:, x0 - 4:x0].reshape(-1, 3)]), axis=0)
    a[y0:, x0:] = ref.astype(np.uint8)
    return Image.fromarray(a, 'RGB')


def _clean_alpha(alpha: np.ndarray) -> np.ndarray | None:
    """Fills holes, drops specks, and says whether the result is a whole character."""
    from scipy import ndimage
    solid = alpha > 128
    frac = solid.mean()
    if frac < 0.06 or frac > 0.93:
        return None
    labels, n = ndimage.label(solid)
    if n == 0:
        return None
    sizes = ndimage.sum(solid, labels, range(1, n + 1))
    keep = np.isin(labels, [i + 1 for i, sz in enumerate(sizes) if sz >= sizes.max() * 0.04])
    filled = ndimage.binary_fill_holes(keep)
    out = alpha.astype(np.float32)
    out[~ndimage.binary_dilation(keep, iterations=2)] = 0        # specks away from the character
    out[filled & ~keep] = 255                                    # holes inside the character
    return np.clip(out, 0, 255).astype(np.uint8)


def _flood_cut(im: Image.Image, tolerance: int = 42):
    from scipy import ndimage
    a = np.asarray(im.convert('RGBA')).copy()
    rgbv = a[:, :, :3].astype(np.int32)
    border = np.concatenate([rgbv[0, ::4], rgbv[-1, ::4], rgbv[::4, 0], rgbv[::4, -1]])
    if border.std(axis=0).max() > 22:      # the photo has a real scene behind: no plain background to remove
        return None
    ref = np.median(border, axis=0)
    near = np.abs(rgbv - ref).sum(axis=2) < tolerance * 3 / 2
    labels, _ = ndimage.label(near)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    bg = np.isin(labels, edge[edge > 0])
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    alpha = ndimage.uniform_filter(alpha.astype(np.float32), 3).astype(np.uint8)   # soft edge
    a[:, :, 3] = np.minimum(a[:, :, 3], alpha)
    return Image.fromarray(a, 'RGBA')


def _photo_card(im: Image.Image) -> Image.Image:
    """A framed photo with a white border, rounded corners and a soft shadow."""
    from PIL import ImageDraw, ImageFilter
    im = im.convert('RGB')
    k = min(1.0, 900 / max(im.size))
    im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    b = max(10, int(min(im.size) * 0.04)); r = b * 2; sh = b
    W, H = im.width + 2 * b, im.height + 2 * b
    out = Image.new('RGBA', (W + sh * 2, H + sh * 2), (0, 0, 0, 0))
    shadow = Image.new('L', out.size, 0)
    ImageDraw.Draw(shadow).rounded_rectangle((sh + 4, sh + 8, sh + W + 4, sh + H + 8), r, fill=110)
    out.putalpha(shadow.filter(ImageFilter.GaussianBlur(sh / 2)))
    card = Image.new('RGBA', (W, H), (255, 255, 255, 255))
    card.paste(im, (b, b))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), r, fill=255)
    out.paste(card, (sh, sh), mask)
    return out


def remove_background(in_path: str, out_path: str, tolerance: int = 42) -> str:
    src = Image.open(in_path)
    src.load()
    if src.mode in ('RGBA', 'LA') and np.asarray(src.convert('RGBA'))[:, :, 3].min() < 10:
        cut = src.convert('RGBA')       # already see-through (a ready-made puppet picture)
    else:
        im = src.convert('RGB')
        if os.path.basename(in_path).startswith('raw_'):
            im = _hide_watermark(im)
        cut = _rembg_cut(im)
        if cut is not None:
            alpha = _clean_alpha(np.asarray(cut)[:, :, 3])
            cut = None if alpha is None else Image.fromarray(np.dstack([np.asarray(cut)[:, :, :3], alpha]), 'RGBA')
        if cut is None:
            f = _flood_cut(im, tolerance)
            if f is not None:
                alpha = _clean_alpha(np.asarray(f)[:, :, 3])
                cut = None if alpha is None else Image.fromarray(np.dstack([np.asarray(f)[:, :, :3], alpha]), 'RGBA')
        if cut is None:
            cut = _photo_card(im)
    box = cut.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    if box:
        cut = cut.crop(box)
    os.makedirs(os.path.dirname(out_path) or '.', exist_ok=True)
    cut.save(out_path)
    return out_path


def _lighten(c, f):
    r, g, b = (c >> 16) & 255, (c >> 8) & 255, c & 255
    return rgb(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f)


def _darken(c, f):
    r, g, b = (c >> 16) & 255, (c >> 8) & 255, c & 255
    return rgb(r * (1 - f), g * (1 - f), b * (1 - f))


def draw_critter(kind: str, color_str: str, out_path: str) -> str:
    """Simple built-in cartoon animals (same drawings as the phone app)."""
    W, H = 520, 700
    color = parse_color(color_str, rgb(244, 162, 97))
    surf = skia.Surface(W, H)
    c = surf.getCanvas()
    c.clear(skia.ColorTRANSPARENT)

    def fp(col):
        return skia.Paint(AntiAlias=True, Color=col, Style=skia.Paint.kFill_Style)
    line = skia.Paint(AntiAlias=True, Color=rgb(60, 40, 30), Style=skia.Paint.kStroke_Style, StrokeWidth=9)
    fill = fp(color); light = fp(_lighten(color, 0.45)); dark = fp(rgb(40, 30, 30)); white = fp(WHITE); pink = fp(rgb(255, 140, 170))

    def oval(l, t, r, b, p):
        c.drawOval(R(l, t, r, b), p); c.drawOval(R(l, t, r, b), line)

    def circle(x, y, r, p):
        c.drawCircle(x, y, r, p); c.drawCircle(x, y, r, line)

    def stroke(col, w):
        return skia.Paint(AntiAlias=True, Color=col, Style=skia.Paint.kStroke_Style, StrokeWidth=w)
    cx = W / 2
    bird = kind in ('bird', 'owl', 'chick', 'parrot', 'duck')
    if kind in ('cat', 'monkey', 'lion'):
        p = skia.Path(); p.moveTo(cx + 120, 560); p.cubicTo(cx + 260, 520, cx + 230, 380, cx + 180, 360)
        c.drawPath(p, stroke(color, 30)); c.drawPath(p, line)
    elif kind in ('dog', 'fox'):
        oval(cx + 110, 430, cx + 230, 520, fill)
    elif kind in ('bunny', 'rabbit'):
        circle(cx + 130, 560, 34, white)
    if not bird and kind != 'fish':
        oval(cx - 120, 590, cx - 30, 680, fill); oval(cx + 30, 590, cx + 120, 680, fill)
    elif bird:
        c.drawLine(cx - 40, 600, cx - 40, 680, stroke(rgb(240, 150, 40), 14))
        c.drawLine(cx + 40, 600, cx + 40, 680, stroke(rgb(240, 150, 40), 14))
    oval(cx - 150, 360, cx + 150, 640, fill)
    oval(cx - 90, 420, cx + 90, 620, light)
    if bird:
        oval(cx - 200, 400, cx - 110, 560, fill); oval(cx + 110, 400, cx + 200, 560, fill)
    else:
        oval(cx - 190, 400, cx - 120, 520, fill); oval(cx + 120, 400, cx + 190, 520, fill)
    for sgn in (-1, 1):
        if kind in ('cat', 'fox'):
            p = skia.Path(); p.moveTo(cx + sgn * 150, 170); p.lineTo(cx + sgn * 120, 40); p.lineTo(cx + sgn * 50, 120); p.close()
            c.drawPath(p, fill); c.drawPath(p, line)
        elif kind in ('bunny', 'rabbit'):
            oval(cx + sgn * 85 - 38, 0, cx + sgn * 85 + 38, 190, fill); oval(cx + sgn * 85 - 18, 30, cx + sgn * 85 + 18, 170, pink)
        elif kind == 'dog':
            oval(cx + sgn * 165 - 50, 120, cx + sgn * 165 + 50, 300, fp(_darken(color, 0.25)))
        elif kind in ('bear', 'monkey', 'panda', 'mouse'):
            circle(cx + sgn * 130, 100, 75 if kind == 'mouse' else 52, dark if kind == 'panda' else fill)
        elif kind == 'elephant':
            oval(cx + sgn * 175 - 95, 90, cx + sgn * 175 + 95, 330, fill)
        elif kind in ('cow', 'pig'):
            oval(cx + sgn * 160 - 50, 110, cx + sgn * 160 + 40, 170, fill)
    if kind == 'lion':
        circle(cx, 210, 190, fp(_darken(color, 0.35)))
    if kind == 'owl':
        for sgn in (-1, 1):
            p = skia.Path(); p.moveTo(cx + sgn * 140, 120); p.lineTo(cx + sgn * 150, 30); p.lineTo(cx + sgn * 70, 90); p.close()
            c.drawPath(p, fill); c.drawPath(p, line)
    circle(cx, 220, 150, fill)
    if kind == 'monkey':
        oval(cx - 105, 190, cx + 105, 350, light)
    if kind == 'panda':
        for sgn in (-1, 1):
            oval(cx + sgn * 55 - 38, 170, cx + sgn * 55 + 38, 250, dark)
    for sgn in (-1, 1):
        ex, ey = cx + sgn * 55, 205
        if kind == 'owl':
            circle(ex, ey, 52, white)
        circle(ex, ey, 30, white)
        c.drawCircle(ex + 4, ey + 4, 17, dark)
        c.drawCircle(ex + 10, ey - 4, 6, white)
    for sgn in (-1, 1):
        c.drawCircle(cx + sgn * 100, 280, 22, fp(argb(150, 255, 140, 170)))
    if bird:
        p = skia.Path(); p.moveTo(cx - 30, 260); p.lineTo(cx + 30, 260); p.lineTo(cx, 310); p.close()
        c.drawPath(p, fp(rgb(250, 160, 40))); c.drawPath(p, line)
    elif kind == 'elephant':
        p = skia.Path(); p.moveTo(cx - 30, 260); p.cubicTo(cx - 40, 380, cx + 40, 420, cx + 70, 360)
        c.drawPath(p, stroke(color, 60)); c.drawPath(p, line)
    elif kind == 'pig':
        oval(cx - 50, 250, cx + 50, 315, pink); c.drawCircle(cx - 18, 282, 9, dark); c.drawCircle(cx + 18, 282, 9, dark)
    elif kind == 'cow':
        oval(cx - 90, 250, cx + 90, 350, light); c.drawCircle(cx - 30, 295, 10, dark); c.drawCircle(cx + 30, 295, 10, dark)
    elif kind == 'frog':
        pass
    else:
        oval(cx - 22, 258, cx + 22, 288, dark)
    if not bird and kind != 'elephant':
        c.drawArc(R(cx - 50, 270, cx + 50, 340), 20, 140, False, line)
    if kind in ('cat', 'fox', 'mouse'):
        thin = stroke(rgb(60, 40, 30), 4)
        for sgn in (-1, 1):
            for k in (0, 1):
                c.drawLine(cx + sgn * 40, 290 + k * 16, cx + sgn * 130, 280 + k * 26, thin)
    save_png(surf.makeImageSnapshot(), out_path)
    return out_path


def frame_at(video: str, sec: float, out: str, max_side: int = 720) -> str:
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    vf = f"scale='if(gt(iw,ih),min({max_side},iw),-2)':'if(gt(iw,ih),-2,min({max_side},ih))'"
    subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-ss', f'{max(0.0, sec):.3f}', '-i', video, '-frames:v', '1',
                    '-vf', vf, '-q:v', '3', out], check=True, creationflags=NO_WINDOW)
    return out


def duration_of(video: str) -> float:
    r = subprocess.run([FFMPEG, '-i', video], capture_output=True, text=True, creationflags=NO_WINDOW)
    import re
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0


def make_thumbnail(o: dict, resolve) -> str:
    """{ image, output, width, height, text, accent, layout: bottom|top|left, badge? } -> JPEG path."""
    W, H = int(o.get('width', 1280)), int(o.get('height', 720))
    out = resolve(o['output'])
    accent = parse_color(o.get('accent'), rgb(255, 214, 10))
    layout = o.get('layout', 'bottom')
    surf = skia.Surface(W, H)
    c = surf.getCanvas()
    c.clear(rgb(20, 20, 30))
    try:
        src = load_image(resolve(o.get('image', '')))
        k = max(W / src.width(), H / src.height())
        w, h = src.width() * k, src.height() * k
        c.drawImageRect(src, R((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2), LINEAR)
    except Exception:
        pass
    shade = skia.Paint()
    if layout == 'top':
        shade.setShader(skia.GradientShader.MakeLinear([skia.Point(0, 0), skia.Point(0, H * 0.6)], [argb(200, 0, 0, 0), skia.ColorTRANSPARENT]))
    elif layout == 'left':
        shade.setShader(skia.GradientShader.MakeLinear([skia.Point(0, 0), skia.Point(W * 0.65, 0)], [argb(210, 0, 0, 0), skia.ColorTRANSPARENT]))
    else:
        shade.setShader(skia.GradientShader.MakeLinear([skia.Point(0, H * 0.35), skia.Point(0, H)], [skia.ColorTRANSPARENT, argb(210, 0, 0, 0)]))
    c.drawRect(R(0, 0, W, H), shade)
    text = (o.get('text') or '').strip().upper()
    boxW = W * 0.58 if layout == 'left' else W * 0.9
    size = min(W, H) * 0.19
    words = text.split()
    while True:
        lines, cur = [], ''
        for w in words:
            t = w if not cur else f'{cur} {w}'
            if T.measure(t, size) > boxW and cur:
                lines.append(cur); cur = w
            else:
                cur = t
        if cur:
            lines.append(cur)
        if (len(lines) <= 3 and all(T.measure(l, size) <= boxW for l in lines)) or size < min(W, H) * 0.06:
            break
        size *= 0.9
    lh = size * 1.08
    if layout == 'top':
        y = H * 0.06 + size
    elif layout == 'left':
        y = H / 2 - lh * (len(lines) - 1) / 2 + size * 0.35
    else:
        y = H * 0.94 - lh * (len(lines) - 1)
    for i, l in enumerate(lines):
        x = W * 0.05 if layout == 'left' else (W - T.measure(l, size)) / 2
        T.draw(c, l, x, y, size, BLACK, stroke=size * 0.16)
        T.draw(c, l, x, y, size, accent if i % 2 == 0 else WHITE)
        y += lh
    badge = (o.get('badge') or '').strip()
    if badge:
        bs = H * 0.07
        bw = T.measure(badge, bs) + H * 0.06
        r = R(W - bw - W * 0.03, H * 0.04, W - W * 0.03, H * 0.04 + H * 0.11)
        c.drawRoundRect(r, H * 0.02, H * 0.02, skia.Paint(AntiAlias=True, Color=rgb(220, 38, 38)))
        T.draw(c, badge, r.left() + H * 0.03, r.bottom() - H * 0.032, bs, WHITE)
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    surf.makeImageSnapshot().save(out, skia.kJPEG, 92)
    return out
