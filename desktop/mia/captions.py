"""Big "creator style" captions and the faceless slideshow look (ports of Captions.kt and Faceless.kt)."""
import math
import re

import skia

from . import text as T
from .stage import LINEAR, R, argb, rgb, clamp, ease, solid_paint, fade


def _rgb_of(c):
    return (c >> 16) & 255, (c >> 8) & 255, c & 255


class Captions:
    def __init__(self, W, H):
        self.W, self.H = W, H
        self.portrait = H > W
        self.s = min(W, H) / 720.0
        self.pill = skia.Paint(AntiAlias=True)

    @staticmethod
    def _ends(words):
        w = [max(2, len(x)) + 1.5 for x in words]
        total = sum(w); acc = 0.0; out = []
        for v in w:
            acc += v / total; out.append(acc)
        return out

    def bold(self, c, text, spoken, accent, yFrac=None, alpha=1.0):
        words = [w for w in re.split(r'\s+', text.strip()) if w]
        if not words or alpha <= 0.01:
            return
        W, H, s = self.W, self.H, self.s
        if yFrac is None:
            yFrac = 0.66 if self.portrait else 0.80
        size = (64 if self.portrait else 56) * s
        maxW = W * 0.86
        space = T.measure('a a', size) - 2 * T.measure('a', size)
        ww = [T.measure(w, size) for w in words]
        pages = []
        i = 0
        while i < len(words):
            lines, lineW, j = 1, 0.0, i
            while j < len(words):
                wv = ww[j] + space
                if lineW + wv > maxW and lineW > 0:
                    if lines == 2:
                        break
                    lines += 1; lineW = 0.0
                lineW += wv; j += 1
                if j - i >= (6 if self.portrait else 9):
                    break
            j = max(j, i + 1)
            pages.append(range(i, j)); i = j
        ends = self._ends(words)
        sp = clamp(spoken, 0.0, 1.0)
        cur = next((k for k, e in enumerate(ends) if e >= sp), len(words) - 1)
        page = next(p for p in pages if cur in p)
        lines, line, lw = [], [], 0.0
        for k in page:
            wv = ww[k] + space
            if lw + wv > maxW and line:
                lines.append(line); line = []; lw = 0.0
            line.append(k); lw += wv
        if line:
            lines.append(line)
        lh = size * 1.32
        y = H * yFrac - lh * (len(lines) - 1) / 2 + size * 0.35
        a = int(255 * clamp(alpha, 0, 1))
        ar, ag, ab = _rgb_of(accent)
        for l in lines:
            total = sum(ww[k] + space for k in l) - space
            x = (W - total) / 2
            for k in l:
                word = words[k]
                if k == cur:
                    c.drawRoundRect(R(x - 10 * s, y - size * 0.95, x + ww[k] + 10 * s, y + size * 0.3), 16 * s, 16 * s,
                                    solid_paint(argb(a * 200 / 255, 0, 0, 0)))
                T.draw(c, word, x, y, size, argb(a, 0, 0, 0), stroke=size * 0.16)
                T.draw(c, word, x, y, size, argb(a, ar, ag, ab) if k == cur else argb(a, 255, 255, 255))
                x += ww[k] + space
            y += lh

    def headline(self, c, text, accent, alpha):
        if not text.strip() or alpha <= 0.01:
            return
        W, H, s = self.W, self.H, self.s
        size = (76 if self.portrait else 64) * s
        maxW = W * 0.9
        words = text.split(' ')
        while True:
            ls, cur = [], ''
            for w in words:
                t = w if not cur else f'{cur} {w}'
                if T.measure(t, size) > maxW and cur:
                    ls.append(cur); cur = w
                else:
                    cur = t
            if cur:
                ls.append(cur)
            if len(ls) <= 3 or size < 30 * s:
                break
            size *= 0.9
        a = int(255 * clamp(alpha, 0, 1))
        ar, ag, ab = _rgb_of(accent)
        y = H * (0.14 if self.portrait else 0.16)
        for l in ls[:3]:
            T.draw(c, l, W / 2, y, size, argb(a, 0, 0, 0), stroke=size * 0.18, align='center')
            T.draw(c, l, W / 2, y, size, argb(a, ar, ag, ab), align='center')
            y += size * 1.2


class Faceless:
    PALETTES = [(rgb(37, 99, 235), rgb(124, 58, 237)), (rgb(219, 39, 119), rgb(234, 88, 12)), (rgb(5, 150, 105), rgb(2, 132, 199)),
                (rgb(79, 70, 229), rgb(15, 23, 42)), (rgb(202, 138, 4), rgb(220, 38, 38))]

    def __init__(self, W, H):
        self.W, self.H = W, H
        # gradients are slow on the CPU: draw the shading and the plain backgrounds once
        surf = skia.Surface(W, H); cc = surf.getCanvas(); cc.clear(skia.ColorTRANSPARENT)
        sp = skia.Paint()
        sp.setShader(skia.GradientShader.MakeLinear([skia.Point(0, H * 0.45), skia.Point(0, H)], [argb(0, 0, 0, 0), argb(170, 0, 0, 0)]))
        cc.drawRect(R(0, H * 0.45, W, H), sp)
        self.shade = surf.makeImageSnapshot()
        self._plain = {}

    def picture(self, c, img, k, variant, alpha):
        W, H = self.W, self.H
        cover = max(W / img.width(), H / img.height())
        zoom_in = variant % 2 == 0
        z = cover * (1.04 + 0.12 * ease(k) if zoom_in else 1.16 - 0.12 * ease(k))
        spareX = img.width() * z - W; spareY = img.height() * z - H
        d = 1 if variant % 4 < 2 else -1
        px = -spareX / 2 + d * spareX * 0.35 * (ease(k) - 0.5)
        py = -spareY / 2 + spareY * 0.2 * (ease(k) - 0.5)
        p = skia.Paint(AntiAlias=True)
        p.setAlpha(int(alpha))
        c.drawImageRect(img, R(px, py, px + img.width() * z, py + img.height() * z), LINEAR, p)

    def fallback(self, c, variant, t):
        W, H = self.W, self.H
        key = variant % len(self.PALETTES)
        if key not in self._plain:
            a, b = self.PALETTES[key]
            g = skia.Paint()
            g.setShader(skia.GradientShader.MakeLinear([skia.Point(0, 0), skia.Point(W, H)], [a, b]))
            surf = skia.Surface(W, H); surf.getCanvas().drawRect(R(0, 0, W, H), g)
            self._plain[key] = surf.makeImageSnapshot()
        c.drawImage(self._plain[key], 0, 0)
        dot = solid_paint(argb(36, 255, 255, 255))
        for i in range(7):
            r = min(W, H) * (0.10 + 0.05 * (i % 3))
            x = W * ((i * 0.23 + 0.03 * math.sin(t * 0.4 + i)) % 1.0)
            y = H * ((i * 0.37 + 0.04 * math.cos(t * 0.3 + i * 2)) % 1.0)
            c.drawCircle(x, y, r, dot)

    def draw(self, c, cur, prev, beatIndex, lt, dur, t):
        k = clamp(lt / max(dur, 0.5), 0, 1)
        c.clear(skia.ColorBLACK)   # pictures with see-through parts must not show the last frame
        if cur is not None:
            self.picture(c, cur, k, beatIndex, 255)
        else:
            self.fallback(c, beatIndex, t)
        cross = 0.45
        if lt < cross and beatIndex > 0:
            a = clamp(int(255 * (1 - lt / cross)), 0, 255)
            if prev is not None:
                self.picture(c, prev, 1.0, beatIndex - 1, a)
            else:
                fade(c, a / 2, self.W, self.H)
        c.drawImage(self.shade, 0, 0)
