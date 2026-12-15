"""Puppet stage drawing: a Skia port of the Android Stage.kt, so videos look the same on PC and phone."""
import math
import random
from collections import OrderedDict

import numpy as np
import skia

from . import text as T


def rgb(r, g, b):
    return skia.Color(int(r), int(g), int(b), 255)


def argb(a, r, g, b):
    return skia.Color(int(r), int(g), int(b), max(0, min(255, int(a))))


WHITE = rgb(255, 255, 255)
BLACK = rgb(0, 0, 0)
LINEAR = skia.SamplingOptions(skia.FilterMode.kLinear)
R = skia.Rect.MakeLTRB


_solid = {}


def solid_paint(color, stroke=0.0):
    """A paint for a see-through colour. Plain translucent colours take a very slow path in
    Skia's CPU renderer; an image shader with the same colour is ~40x faster."""
    a = (color >> 24) & 255
    key = color | 0xFF000000
    sh = _solid.get(key)
    if sh is None:
        surf = skia.Surface(2, 2)
        surf.getCanvas().clear(key)
        sh = surf.makeImageSnapshot().makeShader(skia.TileMode.kRepeat, skia.TileMode.kRepeat)
        _solid[key] = sh
    p = skia.Paint(AntiAlias=True)
    p.setShader(sh)
    p.setAlpha(a)
    if stroke > 0:
        p.setStyle(skia.Paint.kStroke_Style)
        p.setStrokeWidth(stroke)
    return p


def fade(c, a, W, H, r=0, g=0, b=0):
    """Covers the whole frame with a see-through colour (fades to black)."""
    if a <= 0:
        return
    c.drawRect(R(0, 0, W, H), solid_paint(argb(a, r, g, b)))


def clamp(v, a, b):
    return a if v < a else b if v > b else v


def ease(x):
    return 0.5 - 0.5 * math.cos(math.pi * clamp(x, 0.0, 1.0))


def cover_draw(c, img, W, H, paint=None):
    k = max(W / img.width(), H / img.height())
    w, h = img.width() * k, img.height() * k
    c.drawImageRect(img, R((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2), LINEAR, paint)


class Pose:
    __slots__ = ('dx', 'dy', 'rot', 'sx', 'sy', 'flip', 'tint', 'alpha')

    def __init__(self, dx=0.0, dy=0.0, rot=0.0, sx=1.0, sy=1.0, flip=False, tint=0, alpha=255):
        self.dx, self.dy, self.rot, self.sx, self.sy, self.flip, self.tint, self.alpha = dx, dy, rot, sx, sy, flip, tint, alpha


class Stage:
    def __init__(self, W: int, H: int):
        self.W, self.H = W, H
        self.s = min(W, H) / 1080.0
        self.ground = H * 0.93
        self.portrait = H > W
        self.fp = skia.Paint(AntiAlias=True, Style=skia.Paint.kFill_Style)
        self.lp = skia.Paint(AntiAlias=True, Style=skia.Paint.kStroke_Style)
        if self.portrait:
            self.stageRect = R(W * 0.05, H * 0.075, W * 0.95, H * 0.66)
        else:
            self.stageRect = R(W * 0.19, H * 0.09, W * 0.81, H * 0.84)
        self.stageGround = self.stageRect.bottom() + H * 0.035
        self._wall = None
        self._front = None
        self._fold = None
        self._booth = None
        self._backdrop_src = None
        self._backdrop = None
        self._rot_cache = OrderedDict()
        self._pil = {}
        self._keep = []

    # ------------------------------------------------------------ paints
    def fillP(self, color):
        if ((color >> 24) & 255) < 255:
            return solid_paint(color)
        p = self.fp
        p.setColor(color)
        return p

    def lineP(self, color, w):
        if ((color >> 24) & 255) < 255:
            return solid_paint(color, w)
        p = self.lp
        p.setStrokeWidth(w)
        p.setColor(color)
        return p

    @staticmethod
    def gradP(p0, p1, colors):
        p = skia.Paint(AntiAlias=True)
        p.setShader(skia.GradientShader.MakeLinear([skia.Point(*p0), skia.Point(*p1)], colors))
        return p

    def grad(self, c, y0, y1, c0, c1):
        c.drawRect(R(0, y0, self.W, y1), self.gradP((0, y0), (0, y1), [c0, c1]))

    # ------------------------------------------------------------ backgrounds
    def background(self, name: str, image) -> skia.Image:
        W, H, s = self.W, self.H, self.s
        surf = skia.Surface(W, H)
        c = surf.getCanvas()
        if image is not None:
            cover_draw(c, image, W, H)
            return surf.makeImageSnapshot()
        hz = H * 0.72
        if name in ('night', 'terrace'):
            self.grad(c, 0, hz, rgb(12, 18, 55), rgb(45, 55, 120)); self.town(c, hz, True)
            self.grad(c, hz, H, rgb(90, 90, 105), rgb(60, 60, 75))
        elif name in ('room', 'home', 'house'):
            self.room(c)
        elif name in ('classroom', 'school'):
            self.classroom(c)
        elif name == 'beach':
            self.grad(c, 0, hz * 0.8, rgb(80, 180, 245), rgb(200, 235, 250))
            self.grad(c, hz * 0.8, hz, rgb(30, 140, 200), rgb(60, 190, 220))
            self.grad(c, hz, H, rgb(250, 225, 160), rgb(235, 200, 130))
            self.palm(c, W * 0.12, hz + 40 * s); self.palm(c, W * 0.88, hz + 60 * s)
        elif name in ('forest', 'jungle'):
            self.grad(c, 0, hz, rgb(120, 200, 235), rgb(200, 240, 220)); self.trees(c, hz, name == 'jungle'); self.grass(c, hz)
        elif name == 'space':
            self.grad(c, 0, H, rgb(8, 6, 30), rgb(40, 20, 80)); self.planet(c); self.moonGround(c, hz)
        elif name in ('underwater', 'sea', 'ocean'):
            self.grad(c, 0, H, rgb(40, 170, 220), rgb(10, 60, 130)); self.seabed(c, hz)
        elif name in ('snow', 'winter'):
            self.grad(c, 0, hz, rgb(170, 200, 235), rgb(230, 240, 250)); self.hills(c, hz, WHITE, rgb(235, 240, 250))
            self.grad(c, hz, H, WHITE, rgb(220, 230, 245))
        elif name in ('farm', 'village'):
            self.grad(c, 0, hz, rgb(90, 175, 240), rgb(200, 235, 250)); self.hills(c, hz, rgb(140, 200, 120), rgb(120, 190, 105))
            self.barn(c, hz); self.grass(c, hz); self.fence(c, hz)
        elif name in ('city', 'street'):
            self.grad(c, 0, hz, rgb(90, 175, 240), rgb(210, 235, 250)); self.town(c, hz, False)
            self.grad(c, hz, H, rgb(120, 120, 130), rgb(90, 90, 100)); self.road(c, hz)
        elif name in ('track', 'sports', 'playground'):
            self.grad(c, 0, hz, rgb(90, 175, 240), rgb(200, 235, 250)); self.town(c, hz - 60 * s, False)
            self.grass(c, hz - 60 * s); self.track(c)
        else:
            self.grad(c, 0, hz, rgb(70, 160, 240), rgb(190, 230, 250)); self.hills(c, hz, rgb(140, 200, 120), rgb(125, 190, 110))
            self.town(c, hz + 10 * s, False); self.palm(c, W * 0.08, hz + 20 * s); self.palm(c, W * 0.92, hz + 20 * s); self.grass(c, hz)
        return surf.makeImageSnapshot()

    def hills(self, c, base, c1, c2):
        W, s = self.W, self.s
        c.drawOval(R(-W * 0.3, base - 200 * s, W * 0.65, base + 300 * s), self.fillP(c1))
        c.drawOval(R(W * 0.35, base - 160 * s, W * 1.4, base + 300 * s), self.fillP(c2))

    def town(self, c, base, night):
        W, s = self.W, self.s
        r = random.Random(3)
        x = -20.0
        cols = [rgb(244, 214, 160), rgb(240, 190, 150), rgb(250, 236, 200), rgb(230, 170, 175), rgb(200, 220, 235)]
        while x < W:
            bw = (110 + r.randrange(80)) * s; bh = (150 + r.randrange(150)) * s; top = base - bh
            c.drawRect(R(x, top, x + bw, base + 10), self.fillP(rgb(40, 45, 80) if night else cols[r.randrange(len(cols))]))
            c.drawRect(R(x, top, x + bw, base + 10), self.lineP(rgb(25, 25, 50) if night else rgb(150, 110, 80), 3 * s))
            wy = top + 30 * s
            while wy < base - 30 * s:
                wx = x + 20 * s
                while wx < x + bw - 30 * s:
                    lit = r.random() < 0.6
                    col = (rgb(255, 210, 100) if lit else rgb(60, 60, 90)) if night else rgb(110, 140, 170)
                    c.drawRect(R(wx, wy, wx + 26 * s, wy + 34 * s), self.fillP(col))
                    wx += 50 * s
                wy += 70 * s
            x += bw + (10 + r.randrange(30)) * s

    def palm(self, c, x, base):
        s = self.s
        c.drawLine(x, base, x + 15 * s, base - 320 * s, self.lineP(rgb(130, 90, 50), 22 * s))
        for a in range(0, 360, 45):
            rad = a * math.pi / 180
            c.drawLine(x + 15 * s, base - 320 * s, x + 15 * s + 150 * s * math.cos(rad), base - 280 * s + 70 * s * math.sin(rad),
                       self.lineP(rgb(50, 150, 60), 26 * s))

    def grass(self, c, y0):
        W, H, s = self.W, self.H, self.s
        self.grad(c, y0, H, rgb(120, 195, 75), rgb(90, 155, 55))
        r = random.Random(9)
        lp = self.lineP(rgb(70, 140, 50), 3 * s)
        for _ in range(220):
            gx = r.random() * W; gy = y0 + 20 * s + r.random() * (H - y0)
            for k in (-1, 0, 1):
                c.drawLine(gx, gy, gx + k * 8 * s, gy - 16 * s, lp)
        flowers = [rgb(255, 220, 60), rgb(255, 140, 180), WHITE]
        for _ in range(40):
            fx = r.random() * W; fy = y0 + 60 * s + r.random() * (H - y0 - 80 * s)
            c.drawCircle(fx, fy, 7 * s, self.fillP(flowers[r.randrange(3)]))
            c.drawCircle(fx, fy, 3 * s, self.fillP(rgb(240, 150, 40)))

    def trees(self, c, base, jungle):
        W, s = self.W, self.s
        r = random.Random(21)
        for i in range(9):
            x = i * W / 8 + r.random() * 40 * s; th = (260 + r.randrange(200)) * s
            c.drawRect(R(x - 18 * s, base - th, x + 18 * s, base + 10), self.fillP(rgb(120, 80, 45)))
            g = rgb(30, 130 + r.randrange(40), 60) if jungle else rgb(60, 150 + r.randrange(50), 70)
            for k in range(3):
                c.drawCircle(x + (k - 1) * 60 * s, base - th - (50 if k == 1 else 0) * s, 110 * s, self.fillP(g))

    def planet(self, c):
        W, H, s = self.W, self.H, self.s
        r = random.Random(5)
        for _ in range(140):
            c.drawCircle(r.random() * W, r.random() * H * 0.7, (1 + r.randrange(3)) * s, self.fillP(rgb(255, 255, 230)))
        c.drawCircle(W * 0.78, H * 0.22, 150 * s, self.fillP(rgb(240, 150, 90)))
        c.drawOval(R(W * 0.78 - 240 * s, H * 0.22 - 40 * s, W * 0.78 + 240 * s, H * 0.22 + 40 * s), self.lineP(rgb(250, 210, 150), 14 * s))

    def moonGround(self, c, base):
        W, H, s = self.W, self.H, self.s
        self.grad(c, base, H, rgb(170, 170, 185), rgb(120, 120, 140))
        r = random.Random(8)
        for _ in range(14):
            x = r.random() * W; y = base + 40 * s + r.random() * (H - base - 60 * s); rr = (20 + r.randrange(40)) * s
            c.drawOval(R(x - rr, y - rr * 0.35, x + rr, y + rr * 0.35), self.fillP(rgb(130, 130, 150)))

    def seabed(self, c, base):
        W, H, s = self.W, self.H, self.s
        self.grad(c, base, H, rgb(230, 205, 150), rgb(200, 170, 120))
        r = random.Random(4)
        for _ in range(10):
            x = r.random() * W; h = (120 + r.randrange(220)) * s
            path = skia.Path(); y = base + 20 * s; path.moveTo(x, y); k = 0
            while y > base - h:
                y -= 30 * s
                path.lineTo(x + (22 if k % 2 == 0 else -22) * s, y); k += 1
            c.drawPath(path, self.lineP(rgb(40, 160, 90), 14 * s))
        for _ in range(6):
            x = r.random() * W
            c.drawCircle(x, base + 30 * s, (30 + r.randrange(30)) * s, self.fillP(rgb(250, 120, 110)))

    def barn(self, c, base):
        W, s = self.W, self.s
        x = W * 0.62; bw = 300 * s; bh = 230 * s
        c.drawRect(R(x, base - bh, x + bw, base + 5), self.fillP(rgb(200, 50, 50)))
        roof = skia.Path(); roof.moveTo(x - 20 * s, base - bh); roof.lineTo(x + bw / 2, base - bh - 120 * s); roof.lineTo(x + bw + 20 * s, base - bh); roof.close()
        c.drawPath(roof, self.fillP(rgb(120, 60, 40)))
        c.drawRect(R(x + bw * 0.35, base - bh * 0.55, x + bw * 0.65, base + 5), self.fillP(WHITE))

    def fence(self, c, base):
        W, s = self.W, self.s
        x = 0.0
        while x < W:
            c.drawRect(R(x, base - 10 * s, x + 16 * s, base + 90 * s), self.fillP(rgb(230, 200, 150))); x += 60 * s
        c.drawRect(R(0, base + 10 * s, W, base + 26 * s), self.fillP(rgb(230, 200, 150)))
        c.drawRect(R(0, base + 50 * s, W, base + 66 * s), self.fillP(rgb(230, 200, 150)))

    def road(self, c, base):
        W, H, s = self.W, self.H, self.s
        x = 0.0
        while x < W:
            y = base + (H - base) * 0.45
            c.drawRect(R(x, y, x + 70 * s, y + 14 * s), self.fillP(WHITE)); x += 140 * s

    def track(self, c):
        W, H, s = self.W, self.H, self.s
        y0 = H * 0.80
        self.grad(c, y0, H, rgb(215, 105, 75), rgb(190, 85, 60))
        for k in range(4):
            y = y0 + k * (H - y0) / 3
            c.drawLine(0, y, W, y, self.lineP(WHITE, 6 * s))

    def room(self, c):
        W, H, s = self.W, self.H, self.s
        floor = H * 0.74
        self.grad(c, 0, floor, rgb(255, 236, 200), rgb(250, 215, 170))
        c.drawRect(R(W * 0.1, H * 0.15, W * 0.45, H * 0.4), self.fillP(rgb(150, 210, 245)))
        c.drawRect(R(W * 0.1, H * 0.15, W * 0.45, H * 0.4), self.lineP(rgb(150, 100, 60), 16 * s))
        c.drawLine(W * 0.275, H * 0.15, W * 0.275, H * 0.4, self.lineP(rgb(150, 100, 60), 10 * s))
        c.drawRect(R(W * 0.6, H * 0.18, W * 0.88, H * 0.3), self.fillP(rgb(230, 120, 90)))
        c.drawRect(R(W * 0.6, H * 0.18, W * 0.88, H * 0.3), self.lineP(rgb(120, 70, 40), 10 * s))
        self.grad(c, floor, H, rgb(205, 140, 90), rgb(170, 105, 65))
        c.drawOval(R(W * 0.06, H * 0.84, W * 0.94, H * 0.99), self.fillP(rgb(200, 70, 80)))

    def classroom(self, c):
        W, H, s = self.W, self.H, self.s
        floor = H * 0.74
        self.grad(c, 0, floor, rgb(235, 245, 225), rgb(215, 235, 205))
        c.drawRect(R(W * 0.12, H * 0.12, W * 0.88, H * 0.36), self.fillP(rgb(40, 90, 60)))
        c.drawRect(R(W * 0.12, H * 0.12, W * 0.88, H * 0.36), self.lineP(rgb(150, 100, 60), 14 * s))
        T.draw(c, 'A B C  1 2 3', W * 0.2, H * 0.26, 70 * s, WHITE)
        self.grad(c, floor, H, rgb(200, 170, 120), rgb(170, 140, 95))

    # ------------------------------------------------------------ live sky layer
    def liveLayer(self, c, bg, t):
        W, H, s = self.W, self.H, self.s
        if bg in ('night', 'terrace', 'space'):
            r = random.Random(11)
            for _ in range(90):
                a = clamp(int(140 + 115 * math.sin(t * 2 + r.random() * 6)), 0, 255)
                x = r.random() * W; y = r.random() * H * 0.55; rad = (2 + r.randrange(3)) * s
                c.drawCircle(x, y, rad, self.fillP(argb(a, 255, 255, 220)))
            if bg != 'space':
                c.drawCircle(W * 0.75, H * 0.16, 110 * s, self.fillP(rgb(255, 248, 205)))
        elif bg in ('underwater', 'sea', 'ocean'):
            r = random.Random(2)
            for i in range(25):
                x = r.random() * W + 20 * s * math.sin(t * 2 + i); y = H - ((t * 120 * s + r.random() * H) % H)
                c.drawCircle(x, y, (6 + r.randrange(12)) * s, self.lineP(argb(170, 255, 255, 255), 3 * s))
            for k in range(3):
                x = ((t * (60 + k * 30) * s + k * 400 * s) % (W + 300 * s)) - 150 * s
                self.fish(c, x, H * (0.25 + k * 0.12), rgb(255, 170 - k * 40, 60 + k * 60))
        elif bg in ('room', 'home', 'house', 'classroom', 'school'):
            pass
        else:
            sx, sy = W * 0.85, H * 0.1
            lp = self.lineP(rgb(255, 210, 60), 10 * s)
            for k in range(12):
                a = (k * 30 + t * 20) * math.pi / 180
                c.drawLine(sx + 95 * s * math.cos(a), sy + 95 * s * math.sin(a), sx + 140 * s * math.cos(a), sy + 140 * s * math.sin(a), lp)
            c.drawCircle(sx, sy, 80 * s, self.fillP(rgb(255, 240, 200) if bg in ('snow', 'winter') else rgb(255, 220, 70)))
            cp = self.fillP(argb(235, 255, 255, 255))
            for cx0, cy, ck, sp in ((0.1, 0.14, 1.1, 40), (0.6, 0.08, 0.9, 30), (0.35, 0.27, 0.8, 55), (0.85, 0.33, 1.0, 45)):
                x = ((cx0 * W + t * sp * s) % (W + 500 * s)) - 250 * s; y = cy * H; k = ck * s
                for ox, oy, orr in ((0, 0, 60), (60, -25, 70), (130, 0, 60), (65, 15, 60)):
                    c.drawCircle(x + ox * k, y + oy * k, orr * k, cp)

    def fish(self, c, x, y, col):
        s = self.s
        c.drawOval(R(x - 50 * s, y - 28 * s, x + 50 * s, y + 28 * s), self.fillP(col))
        tail = skia.Path(); tail.moveTo(x - 45 * s, y); tail.lineTo(x - 90 * s, y - 30 * s); tail.lineTo(x - 90 * s, y + 30 * s); tail.close()
        c.drawPath(tail, self.fillP(col)); c.drawCircle(x + 25 * s, y - 6 * s, 7 * s, self.fillP(BLACK))

    # ------------------------------------------------------------ characters
    def pose(self, action, lt, dur, t, talking, h, fromLeft, ph) -> Pose:
        W = self.W
        P = Pose()
        tt = t + ph
        pi = math.pi
        if action == 'walk_in':
            u = ease(lt / 2.2); P.dx = (-1 if fromLeft else 1) * (1 - u) * W * 0.75
            if lt < 2.2:
                P.dy = -h * 0.03 * abs(math.sin(lt * 2 * pi * 1.7)); P.rot = 4 * math.sin(lt * 2 * pi * 1.7)
            P.flip = (not fromLeft) and lt < 2.2
        elif action == 'walk_out':
            u = ease((lt - 0.3) / 2.2); P.dx = (-1 if fromLeft else 1) * u * W * 0.75
            if 0.01 <= u <= 0.99:
                P.dy = -h * 0.03 * abs(math.sin(lt * 2 * pi * 1.7)); P.rot = 4 * math.sin(lt * 2 * pi * 1.7)
            P.flip = fromLeft
            if u >= 1:
                P.alpha = 0
        elif action in ('hop', 'jump', 'happy'):
            P.dy = -h * 0.14 * abs(math.sin(tt * pi * 1.5)); P.rot = 3 * math.sin(tt * 3)
        elif action == 'dance':
            P.rot = 9 * math.sin(tt * 6); P.dx = W * 0.03 * math.sin(tt * 3); P.dy = -h * 0.05 * abs(math.sin(tt * 6))
        elif action in ('sad', 'cry'):
            u = ease(lt / 0.8); P.rot = (6 if fromLeft else -6) * u; P.sy = 1 - 0.05 * u; P.tint = argb(90 * u, 80, 110, 200)
        elif action == 'angry':
            u = ease(lt / 0.8); P.dx = W * 0.01 * math.sin(tt * 45) * u; P.dy = -h * 0.03 * abs(math.sin(tt * 7)) * u
            P.tint = argb(120 * u, 255, 40, 30)
        elif action == 'scared':
            P.dx = W * 0.006 * math.sin(tt * 60); P.sx = 0.95; P.sy = 0.95; P.tint = argb(70, 200, 220, 255)
        elif action in ('surprised', 'shocked'):
            k = max(0.0, 1 - abs(lt - 0.35) * 4); P.dy = -h * 0.16 * k; P.sx = 1 - 0.05 * k; P.sy = 1 + 0.06 * k
        elif action == 'run':
            P.dx = W * 0.22 * math.sin(lt * 1.6); P.flip = math.cos(lt * 1.6) < 0
            P.dy = -h * 0.05 * abs(math.sin(tt * 14)); P.rot = -8.0 * (-1 if P.flip else 1)
        elif action == 'fall':
            u = ease((lt - 0.3) / 0.35); P.rot = -70 * u * (1 if fromLeft else -1)
        elif action in ('wave', 'hello', 'bye'):
            P.rot = 7 * math.sin(tt * 5)
        elif action == 'spin':
            sx = math.cos(tt * 7)
            if sx < 0:
                P.flip = True; sx = -sx
            P.sx = max(sx, 0.08)
        elif action == 'sleep':
            P.rot = 8.0 if fromLeft else -8.0; P.sy = 0.97 + 0.02 * math.sin(tt * 1.5)
        elif action == 'grow':
            u = ease(lt / 1.0); P.sx = P.sy = 1 + 0.25 * u
        elif action == 'shrink':
            u = ease(lt / 1.0); P.sx = P.sy = 1 - 0.3 * u
        elif action == 'think':
            P.rot = 5 * math.sin(tt * 1.2); P.dy = -h * 0.01 * math.sin(tt * 2)
        elif action in ('hidden', 'offstage'):
            P.alpha = 0
        else:
            P.sy = 1 + 0.012 * math.sin(tt * 2.2)
        if talking and action not in ('walk_in', 'walk_out', 'run', 'fall', 'hidden', 'offstage'):
            P.dy += -h * 0.022 * abs(math.sin(tt * 9)); P.sy *= 1 + 0.025 * math.sin(tt * 18)
        return P

    def drawCharacter(self, c, img, x, targetH, pose: Pose, ground=None, shadow=True):
        if pose.alpha <= 0:
            return
        ground = self.ground if ground is None else ground
        s = self.s
        k = targetH / img.height()
        lift = clamp(-pose.dy / targetH, 0.0, 0.3)
        sw = img.width() * k * 0.45 * (1 - lift)
        if shadow:
            c.drawOval(R(x + pose.dx - sw, ground - 18 * s, x + pose.dx + sw, ground + 18 * s), self.fillP(argb(90 * (1 - lift), 20, 40, 10)))
        paint = skia.Paint(AntiAlias=True)
        paint.setAlpha(int(pose.alpha))
        if (pose.tint >> 24) & 0xFF:
            paint.setColorFilter(skia.ColorFilters.Blend(pose.tint, skia.BlendMode.kSrcATop))
        X, Y = x + pose.dx, ground + pose.dy
        if abs(pose.rot) < 0.25:
            c.save()
            c.translate(X, Y)
            c.scale(k * pose.sx * (-1 if pose.flip else 1), k * pose.sy)
            c.translate(-img.width() / 2, -img.height())
            c.drawImage(img, 0, 0, LINEAR, paint)
            c.restore()
            return
        # Skia's CPU renderer is very slow at drawing rotated pictures, so turned puppets are
        # made with Pillow and kept (angles in half degrees, sizes in 1% steps).
        rimg, ox, oy = self._turned(img, k, pose)
        c.drawImage(rimg, round(X + ox), round(Y + oy), skia.SamplingOptions(), paint)

    def _turned(self, img, k, pose):
        from PIL import Image
        rot = round(pose.rot * 2) / 2
        fx = round(pose.sx * 100) / 100 * (-1 if pose.flip else 1)
        fy = round(pose.sy * 100) / 100
        key = (id(img), round(k, 4), rot, fx, fy)
        hit = self._rot_cache.get(key)
        if hit is not None:
            return hit
        src = self._pil.get(id(img))
        if src is None:
            arr = img.toarray(colorType=skia.kBGRA_8888_ColorType, alphaType=skia.kPremul_AlphaType)
            src = Image.fromarray(arr, 'RGBa')   # premultiplied, so edges stay clean when resampled
            self._pil[id(img)] = src
            self._keep.append(img)
        w, h = img.width(), img.height()
        a = math.radians(rot)
        ca, sa = math.cos(a), math.sin(a)
        kx, ky = k * fx, k * fy
        pts = []
        for px, py in ((0, 0), (w, 0), (0, h), (w, h)):
            qx, qy = (px - w / 2) * kx, (py - h) * ky
            pts.append((ca * qx - sa * qy, sa * qx + ca * qy))
        ox = math.floor(min(p[0] for p in pts)) - 1; oy = math.floor(min(p[1] for p in pts)) - 1
        ow = int(math.ceil(max(p[0] for p in pts))) + 1 - ox; oh = int(math.ceil(max(p[1] for p in pts))) + 1 - oy
        coeffs = (ca / kx, sa / kx, (ca * ox + sa * oy) / kx + w / 2,
                  -sa / ky, ca / ky, (-sa * ox + ca * oy) / ky + h)
        out = src.transform((max(1, ow), max(1, oh)), Image.AFFINE, coeffs, resample=Image.BILINEAR)
        arr = np.ascontiguousarray(np.asarray(out))
        rimg = skia.Image.fromarray(arr, colorType=skia.kBGRA_8888_ColorType, alphaType=skia.kPremul_AlphaType)
        hit = (rimg, ox, oy)
        self._rot_cache[key] = hit
        if len(self._rot_cache) > 400:
            self._rot_cache.popitem(last=False)
        return hit

    # ------------------------------------------------------------ effects
    def effect(self, c, name, lt):
        W, H, s = self.W, self.H, self.s
        r = random.Random(7)
        if name == 'confetti':
            cols = [rgb(240, 60, 70), rgb(255, 200, 40), rgb(40, 150, 230), rgb(70, 190, 90), rgb(255, 130, 200)]
            for i in range(90):
                x0 = r.random() * W; vy = (120 + r.random() * 140) * s; ph = r.random() * 6
                y = ((r.random() * -400 * s + lt * vy) % (H + 400 * s)) - 200 * s
                x = x0 + 25 * s * math.sin(lt * 3 + ph); w = (10 * abs(math.sin(lt * 5 + ph)) + 3) * s
                c.drawRect(R(x - w, y - 7 * s, x + w, y + 7 * s), self.fillP(cols[i % 5]))
        elif name == 'hearts':
            for i in range(10):
                x = W * (0.08 + i * 0.09) + 20 * s * math.sin(lt * 2 + i)
                y = H - ((lt * 160 * s + i * 230 * s) % (H * 0.8)) - H * 0.15
                self.heart(c, x, y, 34 * s, argb(210, 240, 70, 100))
        elif name == 'rain':
            lp = self.lineP(argb(170, 200, 220, 255), 4 * s)
            for _ in range(120):
                x = r.random() * W; y = (r.random() * H + lt * 1400 * s) % H
                c.drawLine(x, y, x - 8 * s, y + 40 * s, lp)
        elif name == 'snow':
            fp = self.fillP(argb(230, 255, 255, 255))
            for i in range(90):
                x = r.random() * W + 30 * s * math.sin(lt + i); y = (r.random() * H + lt * 140 * s) % H
                c.drawCircle(x, y, (4 + r.randrange(6)) * s, fp)
        elif name in ('stars', 'sparkles', 'magic'):
            for i in range(26):
                x = r.random() * W; y = r.random() * H * 0.7
                self.sparkle(c, x, y, 26 * s * abs(math.sin(lt * 3 + i)))
        elif name == 'bubbles':
            for _ in range(30):
                x = r.random() * W; y = H - ((lt * 150 * s + r.random() * H) % H)
                c.drawCircle(x, y, (8 + r.randrange(16)) * s, self.lineP(argb(200, 255, 255, 255), 3 * s))
        elif name == 'zzz':
            for k in range(3):
                ph = (lt * 0.6 + k / 3) % 1.0
                T.draw(c, 'Z', W * 0.55 + ph * 120 * s, H * 0.45 - ph * 300 * s, 70 * s, argb(255 * (1 - ph), 255, 255, 255))
        elif name == 'wind':
            for i in range(4):
                y0 = H * (0.2 + i * 0.12); x0 = ((lt * 600 * s + i * 330 * s) % (W + 600 * s)) - 300 * s
                path = skia.Path()
                for j in range(12):
                    x = x0 + j * 22 * s; y = y0 + 18 * s * math.sin(j * 0.5 + lt * 6)
                    if j == 0:
                        path.moveTo(x, y)
                    else:
                        path.lineTo(x, y)
                c.drawPath(path, self.lineP(argb(170, 255, 255, 255), 6 * s))

    def heart(self, c, x, y, r, col):
        path = skia.Path(); path.moveTo(x, y + r)
        path.cubicTo(x - r * 2, y - r * 0.2, x - r * 0.8, y - r * 1.6, x, y - r * 0.5)
        path.cubicTo(x + r * 0.8, y - r * 1.6, x + r * 2, y - r * 0.2, x, y + r); path.close()
        c.drawPath(path, self.fillP(col))

    def sparkle(self, c, x, y, r):
        pt = self.lineP(rgb(255, 245, 150), 6 * self.s)
        c.drawLine(x - r, y, x + r, y, pt); c.drawLine(x, y - r, x, y + r, pt)
        c.drawLine(x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5, pt); c.drawLine(x - r * 0.5, y + r * 0.5, x + r * 0.5, y - r * 0.5, pt)

    # ------------------------------------------------------------ text
    def title(self, c, text, y, size, color, alpha):
        if alpha <= 0.01 or not text.strip():
            return
        W, s = self.W, self.s
        ts = size * s
        while T.measure(text, ts) > W * 0.92 and ts > 24 * s:
            ts -= 4 * s
        a = int(255 * clamp(alpha, 0, 1))
        T.draw(c, text, W / 2, y, ts, argb(a, 70, 30, 0), stroke=ts * 0.12, align='center')
        T.draw(c, text, W / 2, y, ts, argb(a, (color >> 16) & 255, (color >> 8) & 255, color & 255), align='center')

    def caption(self, c, speaker, text, nameColor, alpha):
        if not text.strip() or alpha <= 0.01:
            return
        W, H, s = self.W, self.H, self.s
        size = (46 if self.portrait else 40) * s
        maxW = W * 0.84
        lines, cur = [], ''
        for w in text.split(' '):
            t = w if not cur else f'{cur} {w}'
            if T.measure(t, size) > maxW and cur:
                lines.append(cur); cur = w
            else:
                cur = t
        if cur:
            lines.append(cur)
        shown = lines[:4]
        lh = size * 1.25
        top = H * 0.17 if self.portrait else H * 0.06
        boxH = lh * len(shown) + (lh if speaker else 0) + 30 * s
        a = clamp(alpha, 0, 1)
        c.drawRoundRect(R(W * 0.05, top, W * 0.95, top + boxH), 30 * s, 30 * s, self.fillP(argb(175 * a, 20, 20, 40)))
        y = top + 15 * s + size
        if speaker:
            T.draw(c, speaker, W * 0.08, y, size, argb(255 * a, (nameColor >> 16) & 255, (nameColor >> 8) & 255, nameColor & 255)); y += lh
        for l in shown:
            T.draw(c, l, W * 0.08, y, size, argb(255 * a, 255, 255, 255)); y += lh

    # ------------------------------------------------------------ puppet theatre
    def theatreBack(self, c, backdrop, bgName, t):
        W, H, s = self.W, self.H, self.s
        if self._wall is None:
            surf = skia.Surface(W, H); cc = surf.getCanvas()
            self.grad(cc, 0, H, rgb(74, 20, 46), rgb(32, 10, 28))
            n = 9
            for i in range(n):
                cc.drawCircle(W * (i + 0.5) / n, H * 0.025, 7 * s * 1.6, self.fillP(argb(200, 255, 214, 120)))
            self._wall = surf.makeImageSnapshot()
        c.drawImage(self._wall, 0, 0)
        r = self.stageRect
        c.save()
        c.clipRect(r)
        if self._backdrop_src is not backdrop:   # scale the backdrop to the opening once per scene
            bs = skia.Surface(max(1, int(round(r.width()))), max(1, int(round(r.height()))))
            bs.getCanvas().drawImageRect(backdrop, R(0, 0, r.width(), r.height()), LINEAR)
            self._backdrop_src, self._backdrop = backdrop, bs.makeImageSnapshot()
        c.drawImage(self._backdrop, r.left(), r.top())
        c.save()
        c.translate(r.left(), r.top())
        c.scale(r.width() / W, r.height() / H)
        self.liveLayer(c, bgName, t)
        c.restore()
        c.restore()

    def theatreFront(self, c, t):
        """Curtains (gently swaying), valance and stage floor drawn over the acting characters.
        Gradients are slow on the CPU, so the parts are drawn once and reused as pictures."""
        W, H, s = self.W, self.H, self.s
        r = self.stageRect
        red = rgb(178, 24, 43); dark = rgb(110, 10, 25); gold = rgb(240, 190, 60)
        w = r.width() * 0.13
        fw = w / 4
        if self._front is None:
            fs = skia.Surface(max(1, int(math.ceil(fw)) + 1), max(1, int(r.height())))
            fc = fs.getCanvas()
            fc.drawRect(R(0, 0, fw + 1, r.height()), self.gradP((0, 0), (fw, 0), [dark, red, dark]))
            self._fold = fs.makeImageSnapshot()
            surf = skia.Surface(W, H); cc = surf.getCanvas(); cc.clear(skia.ColorTRANSPARENT)
            for side in (0, 1):
                x0 = r.left() if side == 0 else r.right() - w
                ty = r.top() + r.height() * 0.55
                cc.drawRoundRect(R(x0 - 4 * s, ty, x0 + w + 4 * s, ty + 16 * s), 8 * s, 8 * s, self.fillP(gold))
            vh = r.height() * 0.11
            cc.drawRect(R(r.left() - 10 * s, r.top() - 6 * s, r.right() + 10 * s, r.top() + vh * 0.6), self.fillP(red))
            n = 8; sw = (r.width() + 20 * s) / n
            for i in range(n):
                cc.drawArc(R(r.left() - 10 * s + i * sw, r.top() + vh * 0.2, r.left() - 10 * s + (i + 1) * sw, r.top() + vh), 0, 180, True, self.fillP(red))
            cc.drawRect(R(r.left() - 10 * s, r.top() + vh * 0.5, r.right() + 10 * s, r.top() + vh * 0.58), self.fillP(gold))
            fh = H * 0.045
            cc.drawRect(R(r.left() - 14 * s, r.bottom() - fh * 0.3, r.right() + 14 * s, r.bottom() + fh),
                        self.gradP((0, r.bottom() - fh * 0.3), (0, r.bottom() + fh), [rgb(176, 112, 60), rgb(110, 64, 30)]))
            cc.drawRect(R(r.left() - 14 * s, r.bottom() - fh * 0.3, r.right() + 14 * s, r.bottom() - fh * 0.3 + 6 * s), self.fillP(gold))
            cc.drawRect(r, self.lineP(gold, 6 * s))
            self._front = surf.makeImageSnapshot()
        for side in (0, 1):
            x0 = r.left() if side == 0 else r.right() - w
            for k in range(4):
                sway = 3 * s * math.sin(t * 0.8 + k + side)
                c.drawImage(self._fold, round(x0 + k * fw + sway / 2), r.top())
        c.drawImage(self._front, 0, 0)

    def hostSpot(self, i):
        W, H = self.W, self.H
        if self.portrait:
            return (W * (0.26 if i == 0 else 0.74), H * 0.36, H * 1.035)
        return (W * (0.095 if i == 0 else 0.905), H * 0.66, H * 1.03)

    def boothFront(self, c):
        """Booth front panel in front of the hosts (hides their lower bodies like real puppets)."""
        W, H, s = self.W, self.H, self.s
        if self._booth is None:
            top = H * 0.935 if self.portrait else H * 0.94
            surf = skia.Surface(W, H); cc = surf.getCanvas(); cc.clear(skia.ColorTRANSPARENT)
            cc.drawRect(R(0, top, W, H), self.gradP((0, top), (0, H), [rgb(196, 30, 58), rgb(120, 14, 34)]))
            cc.drawRect(R(0, top, W, top + 7 * s), self.fillP(rgb(240, 190, 60)))
            for i in range(7):
                cc.drawCircle(W * (i + 0.5) / 7, top + (H - top) * 0.55, 5 * s, self.fillP(argb(200, 255, 220, 120)))
            self._booth = surf.makeImageSnapshot()
        c.drawImage(self._booth, 0, 0)
