"""Paths to helper programs and data folders."""
import os
import shutil
import subprocess
import sys

NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def _find_ffmpeg() -> str:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        pass
    found = shutil.which('ffmpeg')
    if found:
        return found
    raise RuntimeError('ffmpeg was not found. Run setup.bat again.')


FFMPEG = _find_ffmpeg()

HOME = os.path.expanduser('~')
# finished videos and thumbnails go where people expect them
VIDEOS = os.path.join(HOME, 'Videos', 'Mia Studio')
# working files (voices, pictures, uploads)
DATA = os.path.join(os.environ.get('LOCALAPPDATA', HOME), 'MiaStudio')
for d in (VIDEOS, DATA):
    os.makedirs(d, exist_ok=True)

FOLDERS = {
    'videos': VIDEOS,
    'media': os.path.join(VIDEOS, 'thumbnails'),
    'work': os.path.join(DATA, 'work'),
    'uploads': os.path.join(DATA, 'uploads'),
}
for d in FOLDERS.values():
    os.makedirs(d, exist_ok=True)


def ensure_icu():
    """skia's text shaper reads icudtl.dat next to python.exe."""
    target = os.path.join(os.path.dirname(sys.executable), 'icudtl.dat')
    if os.path.exists(target):
        return
    import skia
    src = os.path.join(os.path.dirname(skia.__file__), 'icudtl.dat')
    if os.path.exists(src):
        try:
            shutil.copy(src, target)
        except OSError:
            pass
