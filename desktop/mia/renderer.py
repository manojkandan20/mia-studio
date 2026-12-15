"""Turns the app's video spec into a finished MP4 on this PC (port of Renderer.kt and ClipRenderer.kt)."""
import os
import subprocess
import tempfile

import numpy as np
import skia

from . import audio
from .audio import SR
from .captions import Captions, Faceless
from .imaging import draw_critter, duration_of, load_image, parse_color
from .paths import resolve
from .stage import Stage, rgb, clamp, fade
from .tools import FFMPEG, FOLDERS, NO_WINDOW

NAME_COLORS = [rgb(255, 214, 10), rgb(120, 200, 255), rgb(150, 240, 140), rgb(255, 150, 200), rgb(255, 170, 90), rgb(200, 160, 255)]


class Cancelled(Exception):
    pass


class Encoder:
    """Raw frames in, H.264 + AAC MP4 out (ffmpeg)."""

    def __init__(self, out, W, H, fps, audio_wav, high=False):
        os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
        self.out = out
        self.tmp = out + '.part.mp4'
        crf = '20' if high else '22'
        self.proc = subprocess.Popen(
            [FFMPEG, '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-']
            + (['-i', audio_wav, '-map', '0:v', '-map', '1:a'] if audio_wav else [])
            + ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-threads', '2', '-pix_fmt', 'yuv420p']
            + (['-c:a', 'aac', '-b:a', '160k', '-shortest'] if audio_wav else ['-an'])
            + ['-movflags', '+faststart', self.tmp],
            stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=NO_WINDOW)
        self.buf = np.zeros((H, W, 4), np.uint8)
        self.info = skia.ImageInfo.Make(W, H, skia.kBGRA_8888_ColorType, skia.kPremul_AlphaType)

    def add(self, surface):
        surface.readPixels(self.info, self.buf)
        try:
            self.proc.stdin.write(self.buf.tobytes())
        except (BrokenPipeError, OSError):
            raise RuntimeError('The video encoder stopped: ' + self.proc.stderr.read().decode('utf8', 'ignore')[-400:])

    def finish(self):
        self.proc.stdin.close()
        err = self.proc.stderr.read().decode('utf8', 'ignore')
        if self.proc.wait() != 0:
            raise RuntimeError('Could not save the video: ' + err[-400:])
        os.replace(self.tmp, self.out)

    def abort(self):
        try:
            self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.kill()
        except Exception:
            pass
        for p in (self.tmp,):
            try:
                os.remove(p)
            except OSError:
                pass


def _load_scaled(ref, W, H):
    try:
        path = resolve(ref)
        if not path or not os.path.exists(path):
            return None
        return load_image(path, max_side=int(max(W, H) * 1.25))
    except Exception:
        return None


def _smooth(x, win):
    """Moving average (fast, via a running sum)."""
    if win < 2 or len(x) == 0:
        return x
    cs = np.cumsum(np.concatenate([[0.0], x.astype(np.float64)]))
    half = win // 2
    idx = np.arange(len(x))
    lo = np.clip(idx - half, 0, len(x)); hi = np.clip(idx + half, 0, len(x))
    return ((cs[hi] - cs[lo]) / np.maximum(1, hi - lo)).astype(np.float32)


def render_video(spec: dict, progress, is_cancelled) -> str:
    W, H = int(spec.get('width', 720)), int(spec.get('height', 1280))
    fps = int(spec.get('fps', 24))
    out = resolve(spec['output'])
    faceless = spec.get('style') == 'faceless'
    language = spec.get('language', 'en-IN')
    chars = spec.get('characters', [])
    char_index = {c['id']: i for i, c in enumerate(chars)}
    scenes = spec.get('scenes', [])
    music_vol = clamp(float(spec.get('musicVolume', 1.0)), 0, 2)

    def check():
        if is_cancelled():
            raise Cancelled('cancelled')

    # ---- 1. voices
    progress('voices', 0.0)
    flat = [(si, bi, b) for si, sc in enumerate(scenes) for bi, b in enumerate(sc.get('beats', []))]
    if not flat:
        raise ValueError('The story has no lines.')
    lines = []
    for si, bi, b in flat:
        sp = b.get('speaker', 'narrator')
        ci = char_index.get(sp)
        v = (chars[ci].get('voice') if ci is not None else spec.get('narrator')) or {}
        name, pitch, rate = audio.pick_voice(language, sp if ci is not None else 'narrator', float(v.get('pitch', 1.0)),
                                             float(v.get('rate', 1.0)), ci or 0, v.get('voiceName'))
        female = name in audio.voices_for(language)[:1]
        lines.append(((b.get('text') or '').strip(), name, pitch, rate, female))
    pcms = audio.synth_all(lines, lambda f: progress('voices', f), is_cancelled)

    beats = []
    t = 0.0
    for k, ((si, bi, b), pcm) in enumerate(zip(flat, pcms)):
        lead = 0.12 if faceless else 0.35
        if k == 0 and not faceless:
            lead += 2.2
        if bi == 0 and scenes[si].get('title') and k != 0 and not faceless:
            lead += 1.6
        acts = b.get('actions') or {}
        action_time = 2.4 if not faceless and any(a in ('walk_in', 'walk_out', 'fall') for a in acts.values()) else 0.0
        tail = 0.25 if faceless else 0.45
        vs = len(pcm) / SR
        dur = max(lead + vs + tail, max(1.2 if faceless else 2.2, lead + action_time))
        if k == len(flat) - 1:
            dur += 1.0 if faceless else 2.0
        beats.append({'scene': si, 'idx': bi, 'b': b, 'voice': pcm, 'start': t + lead, 'dur': dur, 'vs': vs, 't0': t})
        t += dur
    total = t

    # ---- 2. soundtrack: voices + looped music ducked under speech
    progress('music', 0.0)
    n = int(total * SR) + 1
    voice = np.zeros(n, np.float32)
    for bt in beats:
        s0 = int(bt['start'] * SR)
        seg = bt['voice'][: max(0, n - s0)]
        voice[s0:s0 + len(seg)] += seg
    peak = max(1e-4, float(np.abs(voice).max()))
    voice *= 0.92 / peak
    mood = spec.get('music', 'happy')
    mix = voice.copy()
    if mood != 'none' and music_vol > 0:
        loop = audio.music_loop(mood)
        music = np.resize(loop, n)
        # duck the music while someone speaks (smoothed speech envelope)
        env = _smooth((np.abs(voice) > 0.03).astype(np.float32), int(0.25 * SR))
        target = _smooth(np.where(env > 0.05, 0.09, 0.22).astype(np.float32), int(0.6 * SR))
        mix += music * target * music_vol
    fade_n = min(n, int(0.8 * SR))
    mix[n - fade_n:] *= np.linspace(1, 0, fade_n, dtype=np.float32)
    fd, wav = tempfile.mkstemp(suffix='.wav', dir=FOLDERS['work']); os.close(fd)
    audio.write_wav(wav, mix)

    # ---- 3. pictures: the frames are drawn in parallel, one part of the video per CPU core
    progress('frames', 0.0)
    critters = {}
    if not faceless:
        for ch in chars:
            if not ch.get('image') or _load_scaled(ch.get('image'), W, H) is None:
                p = os.path.join(FOLDERS['work'], f"critter_{ch['id']}.png")
                critters[ch['id']] = draw_critter(ch.get('builtin') or 'bear', ch.get('color') or '#F4A261', p)
    ctx = {'spec': spec, 'beats': [{k: v for k, v in bt.items() if k != 'voice'} for bt in beats], 'total': total,
           'critters': critters}
    frames = int(total * fps)
    try:
        _render_parallel(ctx, frames, fps, W, H, wav, out, progress, is_cancelled)
    finally:
        try:
            os.remove(wav)
        except OSError:
            pass
    progress('done', 1.0)
    return out


def _workers(frames):
    if frames < 400:
        return 1
    return max(1, min((os.cpu_count() or 2) - 1, 7, frames // 200))


def _render_parallel(ctx, frames, fps, W, H, wav, out, progress, is_cancelled):
    import multiprocessing as mp
    import time
    n = _workers(frames)
    bounds = [round(frames * i / n) for i in range(n + 1)]
    parts = [os.path.join(FOLDERS['work'], f'part_{os.getpid()}_{int(time.time() * 1000)}_{i}.mp4') for i in range(n)]
    try:
        if n == 1:
            done = [0]

            def report(k):
                done[0] = k
                if k % fps == 0:
                    progress('frames', k / max(1, frames))
            _frames_job(ctx, 0, frames, parts[0], report, is_cancelled)
        else:
            mpc = mp.get_context('spawn')
            counters = [mpc.Value('i', 0) for _ in range(n)]
            cancel = mpc.Event()
            errors = mpc.Queue()
            procs = [mpc.Process(target=_frames_worker, args=(ctx, bounds[i], bounds[i + 1], parts[i], counters[i], cancel, errors),
                                 daemon=True) for i in range(n)]
            for pr in procs:
                pr.start()
            try:
                while any(pr.is_alive() for pr in procs):
                    time.sleep(0.4)
                    if is_cancelled():
                        cancel.set()
                        for pr in procs:
                            pr.join(5)
                        raise Cancelled('cancelled')
                    if not errors.empty():
                        raise RuntimeError(errors.get())
                    progress('frames', sum(cn.value for cn in counters) / max(1, frames))
                if not errors.empty():
                    raise RuntimeError(errors.get())
                if any(pr.exitcode != 0 for pr in procs):
                    raise RuntimeError('Drawing the video stopped unexpectedly. Please try again.')
            finally:
                cancel.set()
                for pr in procs:
                    if pr.is_alive():
                        pr.terminate()
        progress('frames', 0.999)
        _join_parts(parts, wav, out)
    finally:
        for p in parts:
            try:
                os.remove(p)
            except OSError:
                pass


def _join_parts(parts, wav, out):
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    lst = out + '.parts.txt'
    with open(lst, 'w', encoding='utf8') as f:
        for p in parts:
            f.write("file '" + p.replace('\\', '/').replace("'", "'\\''") + "'\n")
    tmp = out + '.part.mp4'
    try:
        r = subprocess.run([FFMPEG, '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-i', wav, '-map', '0:v', '-map', '1:a',
                            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', tmp],
                           capture_output=True, creationflags=NO_WINDOW)
        if r.returncode != 0:
            raise RuntimeError('Could not save the video: ' + r.stderr.decode('utf8', 'ignore')[-400:])
        os.replace(tmp, out)
    finally:
        for p in (lst, tmp):
            try:
                os.remove(p)
            except OSError:
                pass


def _frames_worker(ctx, f0, f1, path, counter, cancel, errors):
    """Runs in its own process: draws frames f0..f1 into a video-only file."""
    try:
        from .tools import ensure_icu
        ensure_icu()

        def report(k):
            counter.value = k
        _frames_job(ctx, f0, f1, path, report, cancel.is_set)
    except Cancelled:
        pass
    except Exception as e:   # noqa: BLE001 - reported to the main process
        import traceback
        errors.put(f'{e}\n{traceback.format_exc()[-800:]}')
        raise SystemExit(1)


def _frames_job(ctx, f0, f1, path, report, is_cancelled):
    spec = ctx['spec']
    beats = ctx['beats']
    total = ctx['total']
    W, H = int(spec.get('width', 720)), int(spec.get('height', 1280))
    fps = int(spec.get('fps', 24))
    faceless = spec.get('style') == 'faceless'
    theatre = not faceless and bool(spec.get('theatre'))
    bold_caps = faceless or spec.get('captionStyle') == 'bold'
    subtitles = spec.get('subtitles', True)
    accent = parse_color(spec.get('accent'), rgb(255, 214, 10))
    chars = spec.get('characters', [])
    char_index = {c['id']: i for i, c in enumerate(chars)}
    hosts = [h for h in (spec.get('hosts') or []) if h in char_index][:2] if theatre else []
    scenes = spec.get('scenes', [])
    title = spec.get('title', '')

    def check():
        if is_cancelled():
            raise Cancelled('cancelled')

    stage = Stage(W, H)
    portrait = H > W
    sprites = []
    if not faceless:
        for ch in chars:
            img = None
            if ch['id'] in ctx['critters']:
                img = load_image(ctx['critters'][ch['id']])
            elif ch.get('image'):
                img = _load_scaled(ch.get('image'), W, H)
            sprites.append(img or skia.Surface(10, 10).makeImageSnapshot())
    cast = []
    for sc in scenes:
        ids = []
        for b in sc.get('beats', []):
            if b.get('speaker') in char_index and b['speaker'] not in ids:
                ids.append(b['speaker'])
            for a in (b.get('actions') or {}):
                if a in char_index and a not in ids:
                    ids.append(a)
        ids = [i for i in ids if i not in hosts]
        if not ids and not hosts:
            ids = [c['id'] for c in chars]
        cast.append(ids)
    scene_start = {}
    for bt in beats:
        scene_start.setdefault(bt['scene'], bt['t0'])

    surface = skia.Surface(W, H)
    c = surface.getCanvas()
    enc = Encoder(path, W, H, fps, None, high=W * H >= 1920 * 1080)
    captions = Captions(W, H)
    fl = Faceless(W, H)
    bg_cache = {}
    cur_pic = prev_pic = None
    pic_index = -1
    bi = 0
    while bi < len(beats) - 1 and f0 / fps >= beats[bi + 1]['t0']:
        bi += 1
    if faceless and bi > 0 and beats[bi - 1]['b'].get('image'):
        cur_pic = _load_scaled(beats[bi - 1]['b']['image'], W, H)
        pic_index = bi - 1
    try:
        for f in range(f0, f1):
            if f % 12 == 0:
                check()
            tm = f / fps
            while bi < len(beats) - 1 and tm >= beats[bi + 1]['t0']:
                bi += 1
            beat = beats[bi]
            sc = scenes[beat['scene']]
            b = beat['b']
            lt = tm - beat['t0']
            speaking = beat['start'] <= tm <= beat['start'] + beat['vs']
            spoken = (tm - beat['start']) / max(0.3, beat['vs'])
            if faceless:
                if pic_index != bi:
                    prev_pic = cur_pic
                    cur_pic = _load_scaled(b.get('image'), W, H) if b.get('image') else None
                    pic_index = bi
                fl.draw(c, cur_pic, prev_pic, bi, lt, beat['dur'], tm)
                stage.effect(c, b.get('effect', 'none'), lt)
                if subtitles and tm >= beat['start'] - 0.05:
                    captions.bold(c, b.get('text', ''), spoken, accent)
                if tm < 2.6:
                    captions.headline(c, title, accent, min(1, tm / 0.3) * min(1, (2.6 - tm) / 0.4))
                end_fade = total - tm
                if end_fade < 0.5:
                    fade(c, 255 * (1 - end_fade / 0.5), W, H)
                enc.add(surface)
                report(f - f0 + 1)
                continue

            si = beat['scene']
            if si not in bg_cache:
                if len(bg_cache) > 3:
                    bg_cache.clear()
                img = _load_scaled(sc.get('bgImage'), W, H) if sc.get('bgImage') else None
                bg_cache[si] = stage.background(sc.get('background', 'park'), img)
            bg = bg_cache[si]
            if theatre:
                stage.theatreBack(c, bg, sc.get('background', 'park'), tm)
            else:
                c.drawImage(bg, 0, 0)
                stage.liveLayer(c, sc.get('background', 'park'), tm)

            def action_for(cid):
                a = (b.get('actions') or {}).get(cid)
                if a is None:
                    for k in range(bi - 1, -1, -1):
                        if beats[k]['scene'] != beat['scene']:
                            break
                        prev = (beats[k]['b'].get('actions') or {}).get(cid)
                        if prev is None:
                            continue
                        a = 'hidden' if prev in ('walk_out', 'hidden', 'offstage') else 'sleep' if prev == 'sleep' else 'idle'
                        break
                return a

            ids = cast[si]
            if theatre:
                c.save(); c.clipRect(stage.stageRect)
            for slot, cid in enumerate(ids):
                ci = char_index.get(cid)
                if ci is None:
                    continue
                ch = chars[ci]
                scale = clamp(float(ch.get('scale', 1) or 1), 0.4, 1.6)
                crowd = 0.85 if len(ids) >= 4 else 1.0
                if theatre:
                    r = stage.stageRect
                    x = r.left() + r.width() * (slot + 1) / (len(ids) + 1)
                    h = r.height() * (0.62 if portrait else 0.66) * scale * crowd
                    ground = stage.stageGround
                else:
                    x = W * (slot + 1) / (len(ids) + 1)
                    h = H * (0.40 if portrait else 0.55) * scale * crowd
                    ground = stage.ground
                pose = stage.pose(action_for(cid) or 'idle', lt, beat['dur'], tm, speaking and b.get('speaker') == cid, h,
                                  slot < len(ids) / 2, ci * 0.7)
                stage.drawCharacter(c, sprites[ci], x, h, pose, ground, shadow=not theatre)
            if theatre:
                c.restore()
                stage.effect(c, b.get('effect', 'none'), lt)
                stage.theatreFront(c, tm)
            else:
                stage.effect(c, b.get('effect', 'none'), lt)

            for i, cid in enumerate(hosts):
                ci = char_index[cid]
                x, h, ground = stage.hostSpot(i)
                a = action_for(cid) or 'idle'
                if a in ('walk_in', 'walk_out', 'hidden', 'offstage', 'run', 'fall'):
                    a = 'idle'
                pose = stage.pose(a, lt, beat['dur'], tm, speaking and b.get('speaker') == cid, h, i == 0, ci * 0.9 + 0.4)
                pose.rot += 2 if i == 0 else -2
                stage.drawCharacter(c, sprites[ci], x, h, pose, ground, shadow=False)
            if theatre and hosts:
                stage.boothFront(c)

            if subtitles and bold_caps and tm >= beat['start'] - 0.05:
                yf = (0.56 if portrait else 0.74) if theatre else (0.66 if portrait else 0.80)
                captions.bold(c, b.get('text', ''), spoken, accent, yf)
            elif subtitles and tm >= beat['start'] - 0.1:
                ci = char_index.get(b.get('speaker'))
                name = chars[ci].get('name', chars[ci]['id']) if ci is not None else None
                col = NAME_COLORS[ci % len(NAME_COLORS)] if ci is not None else rgb(255, 255, 255)
                stage.caption(c, name, b.get('text', ''), col, min((tm - beat['start'] + 0.1) / 0.25, 1))
            ty = H * (0.10 if portrait else 0.12)
            if tm < 3.0:
                stage.title(c, title, ty, 96 if portrait else 84, rgb(255, 214, 10), min(1, tm / 0.5) * min(1, (3.0 - tm) / 0.5))
            if beat['idx'] == 0 and sc.get('title') and bi != 0 and lt < 2.2:
                stage.title(c, sc['title'], ty, 78, rgb(255, 255, 255), min(1, lt / 0.4) * min(1, (2.2 - lt) / 0.4))
            nxt = next((bt['t0'] for bt in beats if bt['scene'] == si + 1), total)
            edge = min(tm - scene_start[si], total - tm, nxt - tm)
            if edge < 0.35:
                fade(c, 255 * (1 - edge / 0.35), W, H)
            enc.add(surface)
            report(f - f0 + 1)
        enc.finish()
    except BaseException:
        enc.abort()
        raise


# ------------------------------------------------------------------ "Edit my clips"

def render_clips(spec: dict, progress, is_cancelled) -> str:
    W, H = int(spec.get('width', 720)), int(spec.get('height', 1280))
    fps = int(spec.get('fps', 30))
    out = resolve(spec['output'])
    fit = spec.get('fit', 'cover')
    title = spec.get('title', '')
    subtitles = spec.get('subtitles', True)
    mood = spec.get('music', 'none')
    music_vol = clamp(float(spec.get('musicVolume', 0.6)), 0, 2)
    accent = parse_color(spec.get('accent'), rgb(255, 214, 10))
    clips = []
    for c in spec.get('clips', []):
        path = resolve(c['path'])
        full = duration_of(path)
        if full <= 0:
            raise ValueError('One of the clips could not be read.')
        start = clamp(float(c.get('start', 0)), 0, max(0.0, full - 0.3))
        end = float(c.get('end', -1))
        end = full if end <= 0 or end > full else end
        if end - start < 0.3:
            end = min(full, start + 0.3)
        clips.append({'path': path, 'start': start, 'end': end, 'text': c.get('text', ''), 'volume': clamp(float(c.get('volume', 1)), 0, 2)})
    if not clips:
        raise ValueError('Add at least one clip.')
    total = sum(c['end'] - c['start'] for c in clips)

    progress('voices', 0.0)
    n = int(total * SR) + 1
    mix = np.zeros(n, np.float32)
    off = 0
    for i, c in enumerate(clips):
        if is_cancelled():
            raise Cancelled('cancelled')
        r = subprocess.run([FFMPEG, '-v', 'error', '-ss', f"{c['start']:.3f}", '-t', f"{c['end'] - c['start']:.3f}", '-i', c['path'],
                            '-vn', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, creationflags=NO_WINDOW)
        pcm = np.frombuffer(r.stdout, np.float32)
        length = int((c['end'] - c['start']) * SR)
        seg = pcm[:min(length, n - off)] * c['volume']
        mix[off:off + len(seg)] += seg
        off += length
        progress('voices', (i + 1) / len(clips))
    progress('music', 0.0)
    if mood != 'none' and music_vol > 0:
        mix += np.resize(audio.music_loop(mood), n) * 0.35 * music_vol
    peak = float(np.abs(mix).max()) if n else 0
    if peak > 0.98:
        mix = mix / peak * 0.95
    fade_n = min(n, int(0.6 * SR))
    mix[n - fade_n:] *= np.linspace(1, 0, fade_n, dtype=np.float32)
    fd, wav = tempfile.mkstemp(suffix='.wav', dir=FOLDERS['work']); os.close(fd)
    audio.write_wav(wav, mix)

    surface = skia.Surface(W, H)
    cv = surface.getCanvas()
    enc = Encoder(out, W, H, fps, wav, high=W * H >= 1920 * 1080)
    captions = Captions(W, H)
    total_frames = max(1, round(total * fps))
    written = 0
    clip_t = 0.0
    try:
        for c in clips:
            dur = c['end'] - c['start']
            count = round(dur * fps)
            # ffmpeg scales, rotates and (for "fit") puts the clip over a blurred copy of itself
            if fit == 'cover':
                vf = f"fps={fps},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1"
            else:
                vf = (f"fps={fps},split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                      f"boxblur=20:2,eq=brightness=-0.25[bg];[b]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];"
                      f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1")
            dec = subprocess.Popen([FFMPEG, '-v', 'error', '-ss', f"{c['start']:.3f}", '-t', f'{dur:.3f}', '-i', c['path'], '-an',
                                    '-filter_complex' if fit != 'cover' else '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'bgra', '-'],
                                   stdout=subprocess.PIPE, creationflags=NO_WINDOW)
            fsize = W * H * 4
            last = None
            for idx in range(count):
                if idx % 12 == 0 and is_cancelled():
                    dec.kill()
                    raise Cancelled('cancelled')
                raw = dec.stdout.read(fsize)
                cv.clear(skia.ColorBLACK)
                if raw and len(raw) == fsize:
                    arr = np.frombuffer(raw, np.uint8).reshape(H, W, 4)
                    last = skia.Image.fromarray(arr, colorType=skia.kBGRA_8888_ColorType, alphaType=skia.kOpaque_AlphaType)
                if last is not None:
                    cv.drawImage(last, 0, 0)
                lt = idx / fps
                if subtitles and (c['text'] or '').strip():
                    captions.bold(cv, c['text'], lt / dur, accent)
                t = clip_t + lt
                if title.strip() and t < 2.6:
                    captions.headline(cv, title, accent, min(1, t / 0.3) * min(1, (2.6 - t) / 0.4))
                end_fade = total - t
                if end_fade < 0.4:
                    fade(cv, 255 * (1 - end_fade / 0.4), W, H)
                enc.add(surface)
                written += 1
                if written % fps == 0:
                    progress('frames', written / total_frames)
            dec.stdout.close()
            dec.wait()
            clip_t += dur
        enc.finish()
    except BaseException:
        enc.abort()
        raise
    finally:
        try:
            os.remove(wav)
        except OSError:
            pass
    progress('done', 1.0)
    return out
