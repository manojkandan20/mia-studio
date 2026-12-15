"""Maps the picture/video references the app uses to files on this PC.

The app (running in the window) refers to files as:
  /files/<folder>/<name>     files this program made or received (videos, thumbnails, uploads, ...)
  /assets/...  or /_expo/... files that ship with the app (Mia and Arjun pictures)
  http(s)://...              pictures on the internet (downloaded once and kept)
  data:...                   pictures inside the text itself
"""
import base64
import hashlib
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from .tools import FOLDERS

STATIC = {'dir': ''}   # set by the server to the folder of the exported app


def url_for(path: str) -> str:
    """Absolute path of a file we made -> /files/... reference (or the path itself if outside our folders)."""
    ap = os.path.abspath(path)
    for kind, d in FOLDERS.items():
        d = os.path.abspath(d)
        if ap.lower().startswith(d.lower() + os.sep):
            return '/files/' + kind + '/' + urllib.parse.quote(os.path.relpath(ap, d).replace(os.sep, '/'))
    return ap


def resolve(ref: str) -> str:
    """App reference -> absolute path on disk (downloads/decodes when needed)."""
    if not ref:
        return ''
    ref = ref.split('?v=')[0]
    if ref.startswith('file://'):
        ref = urllib.parse.unquote(ref[len('file://'):])
        if re.match(r'^/[A-Za-z]:/', ref):
            ref = ref[1:]
    if ref.startswith('/files/'):
        kind, _, name = ref[len('/files/'):].partition('/')
        base = FOLDERS.get(kind)
        if not base:
            raise ValueError(f'Unknown folder: {kind}')
        full = os.path.abspath(os.path.join(base, urllib.parse.unquote(name)))
        if not full.lower().startswith(os.path.abspath(base).lower()):
            raise ValueError('Bad path')
        os.makedirs(os.path.dirname(full), exist_ok=True)
        return full
    if ref.startswith('http://') or ref.startswith('https://'):
        u = urllib.parse.urlparse(ref)
        if u.hostname in ('localhost', '127.0.0.1') and u.path.startswith(('/files/', '/assets/', '/_expo/')):
            return resolve(urllib.parse.unquote(u.path))
        return download(ref)
    if ref.startswith('data:'):
        head, _, data = ref.partition(',')
        raw = base64.b64decode(data) if ';base64' in head else urllib.parse.unquote_to_bytes(data)
        ext = {'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4'}.get(head[5:].split(';')[0], '.bin')
        out = os.path.join(FOLDERS['uploads'], hashlib.sha1(raw).hexdigest()[:20] + ext)
        if not os.path.exists(out):
            with open(out, 'wb') as f:
                f.write(raw)
        return out
    if ref.startswith('/') and STATIC['dir'] and not re.match(r'^/[A-Za-z]:', ref):
        full = os.path.abspath(os.path.join(STATIC['dir'], urllib.parse.unquote(ref.lstrip('/'))))
        if full.lower().startswith(os.path.abspath(STATIC['dir']).lower()) and os.path.exists(full):
            return full
    return ref   # a plain Windows path


_one_at_a_time = threading.Lock()


def _get(url: str) -> bytes:
    """Free picture services allow only a few pictures at a time from one computer: ask one at a
    time, and when told to wait (402/429/503), wait a little and ask again."""
    req = urllib.request.Request(url, headers={'User-Agent': 'MiaStudio/1.0 (video maker app)'})
    with _one_at_a_time:
        for wait in (6, 15, 0):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code not in (402, 429, 503) or not wait:
                    raise
            time.sleep(wait)
    raise RuntimeError('unreachable')


def download(url: str, min_bytes: int = 0) -> str:
    name = hashlib.sha1(url.encode('utf8')).hexdigest()[:20]
    ext = os.path.splitext(urllib.parse.urlparse(url).path)[1][:5] or '.jpg'
    out = os.path.join(FOLDERS['work'], 'web_' + name + ext)
    if os.path.exists(out) and os.path.getsize(out) > min_bytes:
        return out
    data = _get(url)
    if len(data) < min_bytes:
        raise ValueError('The picture could not be made.')
    with open(out, 'wb') as f:
        f.write(data)
    return out
