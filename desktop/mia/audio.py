"""Voices (free Microsoft neural voices, with the Windows voice as an offline fallback) and original music."""
import asyncio
import hashlib
import math
import os
import subprocess
import tempfile

import numpy as np

from .tools import FFMPEG, FOLDERS, NO_WINDOW

SR = 44100

# (female, male) neural voices per language
VOICES = {
    'en': ('en-IN-NeerjaNeural', 'en-IN-PrabhatNeural'),
    'hi': ('hi-IN-SwaraNeural', 'hi-IN-MadhurNeural'),
    'ta': ('ta-IN-PallaviNeural', 'ta-IN-ValluvarNeural'),
    'te': ('te-IN-ShrutiNeural', 'te-IN-MohanNeural'),
    'kn': ('kn-IN-SapnaNeural', 'kn-IN-GaganNeural'),
    'ml': ('ml-IN-SobhanaNeural', 'ml-IN-MidhunNeural'),
    'mr': ('mr-IN-AarohiNeural', 'mr-IN-ManoharNeural'),
    'bn': ('bn-IN-TanishaaNeural', 'bn-IN-BashkarNeural'),
    'gu': ('gu-IN-DhwaniNeural', 'gu-IN-NiranjanNeural'),
    'ur': ('ur-IN-GulNeural', 'ur-IN-SalmanNeural'),
}


def voices_for(language: str):
    return VOICES.get((language or 'en').split('-')[0].lower(), VOICES['en'])


def pick_voice(language: str, char_id: str, pitch: float, rate: float, index: int, voice_name=None):
    """Turns the app's (pitch, rate) voice into an edge-tts voice + prosody."""
    female, male = voices_for(language)
    if voice_name and voice_name.endswith('Neural'):
        name = voice_name
    elif char_id == 'mia' or char_id == 'narrator':
        name = female
    elif char_id == 'arjun':
        name = male
    elif pitch >= 1.25:
        name = female
    elif pitch < 0.95:
        name = male
    else:
        name = female if index % 2 == 0 else male
    hz = max(-40, min(45, int(round((pitch - 1.0) * 70))))
    pct = max(-40, min(50, int(round((rate - 1.0) * 100))))
    return name, f'{hz:+d}Hz', f'{pct:+d}%'


def decode(path: str) -> np.ndarray:
    """Any audio file to mono float32 at 44.1 kHz."""
    r = subprocess.run([FFMPEG, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                       capture_output=True, creationflags=NO_WINDOW)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def _cache_path(text, voice, pitch, rate):
    h = hashlib.sha1(f'{voice}|{pitch}|{rate}|{text}'.encode('utf8')).hexdigest()[:20]
    d = os.path.join(FOLDERS['work'], 'tts')
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, h + '.mp3')


async def _edge_one(text, voice, pitch, rate, out, sem):
    import edge_tts
    async with sem:
        for attempt in range(3):
            try:
                tmp = out + '.part'
                await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(tmp)
                if os.path.getsize(tmp) > 0:
                    os.replace(tmp, out)
                    return True
            except Exception:
                await asyncio.sleep(1.0 + attempt)
        return False


def _windows_voice(text: str, rate: float, female: bool) -> np.ndarray:
    """Offline fallback: the voice built into Windows."""
    fd, wav = tempfile.mkstemp(suffix='.wav'); os.close(fd)
    fd, txt = tempfile.mkstemp(suffix='.txt'); os.close(fd)
    with open(txt, 'w', encoding='utf8') as f:
        f.write(text)
    gender = 'Female' if female else 'Male'
    ps = (
        'Add-Type -AssemblyName System.Speech;'
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;'
        f'try {{ $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::{gender}) }} catch {{}};'
        f'$s.Rate = {max(-5, min(5, int(round((rate - 1) * 10))))};'
        f"$s.SetOutputToWaveFile('{wav}');"
        f"$s.Speak([IO.File]::ReadAllText('{txt}', [Text.Encoding]::UTF8)); $s.Dispose()"
    )
    try:
        subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, timeout=120, creationflags=NO_WINDOW)
        return decode(wav) if os.path.exists(wav) and os.path.getsize(wav) > 100 else np.zeros(0, np.float32)
    finally:
        for p in (wav, txt):
            try:
                os.remove(p)
            except OSError:
                pass


def synth_all(lines, progress=None, cancelled=lambda: False):
    """lines: list of (text, voice, pitch, rate, female). Returns list of float32 arrays (one per line)."""
    paths = [_cache_path(t, v, p, r) if t.strip() else None for (t, v, p, r, _f) in lines]
    todo = [(i, l) for i, l in enumerate(lines) if paths[i] and not os.path.exists(paths[i])]

    async def run():
        sem = asyncio.Semaphore(6)
        done = 0
        tasks = [asyncio.ensure_future(_edge_one(l[0], l[1], l[2], l[3], paths[i], sem)) for i, l in todo]
        for fut in asyncio.as_completed(tasks):
            await fut
            done += 1
            if progress:
                progress(done / max(1, len(todo)) * 0.9)
            if cancelled():
                for t in tasks:
                    t.cancel()
                raise InterruptedError('cancelled')
    if todo:
        try:
            asyncio.run(run())
        except InterruptedError:
            raise
        except Exception:
            pass
    out = []
    for i, (t, v, p, r, female) in enumerate(lines):
        if cancelled():
            raise InterruptedError('cancelled')
        if not paths[i]:
            out.append(np.zeros(0, np.float32)); continue
        if os.path.exists(paths[i]):
            pcm = decode(paths[i])
        else:   # no internet: use the Windows voice
            pcm = _windows_voice(t, 1.0 + float(r.rstrip('%')) / 100, female)
        out.append(pcm)
    if progress:
        progress(1.0)
    return out


# ------------------------------------------------------------------ music (original, no copyright claims)
C = (261.6, 329.6, 392.0); G = (196.0, 246.9, 293.7); Am = (220.0, 261.6, 329.6); F = (174.6, 220.0, 261.6)
Dm = (146.8, 174.6, 220.0); Bb = (233.1, 293.7, 349.2); E = (164.8, 207.7, 246.9)


def _mood(name):
    if name == 'calm':
        return 78.0, [F, C, Dm, Bb], [523.3, 440.0, 392.0, 349.2, 392.0, 440.0, 349.2, 293.7], False, 0.7
    if name == 'adventure':
        return 128.0, [Am, F, C, G], [659.3, 659.3, 784.0, 880.0, 784.0, 659.3, 587.3, 523.3], True, 1.0
    if name == 'spooky':
        return 88.0, [Dm, Bb, Dm, E], [293.7, 349.2, 311.1, 293.7, 233.1, 220.0, 207.7, 220.0], False, 0.8
    if name == 'sleepy':
        return 66.0, [C, Am, F, G], [392.0, 329.6, 261.6, 329.6, 293.7, 246.9, 196.0, 261.6], False, 0.55
    return 112.0, [C, Am, F, G], [659.3, 784.0, 880.0, 784.0, 659.3, 587.3, 523.3, 587.3,
                                  659.3, 587.3, 523.3, 440.0, 523.3, 587.3, 523.3, 392.0], True, 1.0


def _pluck(buf, freq, start, dur, amp, decay):
    s = int(start * SR)
    if s >= len(buf):
        return
    n = min(int(dur * SR), len(buf) - s)
    t = np.arange(n) / SR
    env = np.exp(-t * decay) * np.minimum(1.0, t * 200)
    v = np.sin(2 * math.pi * freq * t) + 0.4 * np.sin(4 * math.pi * freq * t) + 0.15 * np.sin(6 * math.pi * freq * t)
    buf[s:s + n] += (amp * env * v).astype(np.float32)


def render_music(total_sec: float, name: str) -> np.ndarray:
    buf = np.zeros(int(total_sec * SR) + 1, np.float32)
    bpm, chords, melody, strum, amp = _mood(name)
    beat = 60.0 / bpm
    t, b = 0.0, 0
    while t < total_sec:
        ch = chords[(b // 4) % len(chords)]
        _pluck(buf, ch[0] / 2, t, 1.3, 0.22 * amp, 4.0)
        if strum:
            for k, f in enumerate(ch):
                _pluck(buf, f, t + 0.02 * k + (beat / 2 if b % 2 == 1 else 0.0), 0.6, 0.09 * amp, 4.5)
        elif b % 2 == 0:
            for k, f in enumerate(ch):
                _pluck(buf, f, t + 0.12 * k, 1.6, 0.06 * amp, 2.0)
        if b % 2 == 0:
            _pluck(buf, melody[(b // 2) % len(melody)], t, 0.7 if strum else 1.4, 0.10 * amp, 4.5 if strum else 2.2)
        t += beat; b += 1
    peak = max(1e-6, float(np.abs(buf).max()))
    return buf / peak


_loops = {}


def music_loop(name: str) -> np.ndarray:
    """A seamless loop (32 beats) for one mood."""
    if name not in _loops:
        bpm = _mood(name)[0]
        length = 32 * 60.0 / bpm
        raw = render_music(length + 2.0, name)
        n = int(length * SR)
        out = raw[:n].copy()
        tail = raw[n:]
        out[:len(tail)] += tail
        _loops[name] = out / max(1e-6, float(np.abs(out).max()))
    return _loops[name]


def write_wav(path: str, mix: np.ndarray):
    import wave
    pcm = (np.clip(mix, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())
