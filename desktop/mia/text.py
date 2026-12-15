"""Text drawing with real shaping and font fallback (Hindi, Tamil, Telugu, ... and emoji).

Laying out and painting text is slow on the CPU, so each piece of text is drawn once into a
small picture and reused (fades only change the picture's opacity)."""
import math
from collections import OrderedDict

import skia

_fc = skia.textlayout_FontCollection()
_fc.setDefaultFontManager(skia.FontMgr())
FAMILIES = ['Segoe UI', 'Nirmala UI', 'Segoe UI Emoji', 'Arial']
_uni = skia.Unicode.ICU_Make()
_paras: "OrderedDict[tuple, object]" = OrderedDict()
_imgs: "OrderedDict[tuple, tuple]" = OrderedDict()


def _para(text: str, size: float, color: int, stroke: float = 0.0):
    key = (text, round(size, 1), color, round(stroke, 1))
    p = _paras.get(key)
    if p is not None:
        _paras.move_to_end(key)
        return p
    ts = skia.textlayout_TextStyle()
    ts.setFontFamilies(FAMILIES)
    ts.setFontSize(size)
    ts.setFontStyle(skia.FontStyle.Bold())
    paint = skia.Paint(AntiAlias=True, Color=color)
    if stroke > 0:
        paint.setStyle(skia.Paint.kStroke_Style)
        paint.setStrokeWidth(stroke)
        paint.setStrokeJoin(skia.Paint.kRound_Join)
    ts.setForegroundPaint(paint)
    ps = skia.textlayout_ParagraphStyle()
    ps.setTextStyle(ts)
    b = skia.textlayout_ParagraphBuilder.make(ps, _fc, _uni)
    b.pushStyle(ts)
    b.addText(text)
    p = b.Build()
    p.layout(100000)
    _paras[key] = p
    if len(_paras) > 2000:
        _paras.popitem(last=False)
    return p


def measure(text: str, size: float) -> float:
    if not text:
        return 0.0
    return _para(text, size, 0xFFFFFFFF).LongestLine


def _image(text, size, color, stroke):
    key = (text, round(size, 1), color, round(stroke, 1))
    hit = _imgs.get(key)
    if hit is not None:
        _imgs.move_to_end(key)
        return hit
    p = _para(text, size, color, stroke)
    pad = int(math.ceil(stroke + size * 0.25)) + 2
    w = int(math.ceil(p.LongestLine)) + 2 * pad
    h = int(math.ceil(p.Height)) + 2 * pad
    surf = skia.Surface(max(1, w), max(1, h))
    c = surf.getCanvas()
    c.clear(skia.ColorTRANSPARENT)
    p.paint(c, pad, pad)
    hit = (surf.makeImageSnapshot(), pad, p.AlphabeticBaseline, p.LongestLine)
    _imgs[key] = hit
    if len(_imgs) > 1500:
        _imgs.popitem(last=False)
    return hit


_alpha_paint = skia.Paint()


def draw(c: skia.Canvas, text: str, x: float, baseline: float, size: float, color: int,
         stroke: float = 0.0, align: str = 'left'):
    """Draws text with its baseline at `baseline`. align: left | center."""
    if not text:
        return
    a = (color >> 24) & 255
    if a == 0:
        return
    img, pad, base, width = _image(text, size, color | 0xFF000000, stroke)
    if align == 'center':
        x -= width / 2
    if a >= 255:
        c.drawImage(img, x - pad, baseline - base - pad)
    else:
        _alpha_paint.setAlpha(a)
        c.drawImage(img, x - pad, baseline - base - pad, skia.SamplingOptions(), _alpha_paint)
