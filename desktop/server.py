"""Mia Studio for Windows.

Serves the Mia Studio app to a desktop window and makes the videos on this PC:
puppet shows, faceless videos and clip edits, with free voices and original music.
Only this computer can reach it (it listens on 127.0.0.1).
"""
import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from mia.tools import FOLDERS, ensure_icu  # noqa: E402

ensure_icu()

from mia import imaging, paths  # noqa: E402
from mia.paths import resolve, url_for  # noqa: E402

PORT = int(os.environ.get('MIA_PORT', '8770'))
APP_DIR = os.path.join(HERE, 'app')
paths.STATIC['dir'] = APP_DIR
MARK = b'<script>window.MIA_DESKTOP=true</script>'
IDLE_EXIT = 180   # seconds without the window open before the program closes itself

jobs = {}
jobs_lock = threading.Lock()
last_seen = [time.time()]


class Job:
    def __init__(self, kind, spec):
        self.id = uuid.uuid4().hex[:12]
        self.kind, self.spec = kind, spec
        self.stage, self.progress = 'voices', 0.0
        self.result = self.error = None
        self.done = False
        self.cancel = False

    def run(self):
        from mia import renderer
        try:
            fn = renderer.render_clips if self.kind == 'clips' else renderer.render_video
            out = fn(self.spec, self.report, lambda: self.cancel)
            self.result = url_for(out)
        except renderer.Cancelled:
            self.error = 'cancelled'
        except Exception as e:  # noqa: BLE001 - shown to the user
            traceback.print_exc()
            self.error = str(e) or e.__class__.__name__
        finally:
            self.done = True

    def report(self, stage, progress):
        self.stage, self.progress = stage, float(progress)

    def state(self):
        return {'id': self.id, 'stage': self.stage, 'progress': self.progress, 'done': self.done,
                'error': self.error, 'result': self.result}


def busy():
    return any(not j.done for j in jobs.values())


# ------------------------------------------------------------------ API

def api(path, body):
    last_seen[0] = time.time()
    if path == 'ping':
        return {'ok': True, 'videos': FOLDERS['videos']}
    if path == 'render':
        with jobs_lock:
            if busy():
                raise ValueError('Another video is being made. Please wait for it to finish.')
            j = Job(body.get('kind', 'video'), body['spec'])
            jobs[j.id] = j
        threading.Thread(target=j.run, daemon=True).start()
        return {'job': j.id}
    if path.startswith('job/'):
        j = jobs.get(path[4:])
        if not j:
            raise ValueError('Unknown job')
        return j.state()
    if path == 'cancel':
        for j in jobs.values():
            j.cancel = True
        return {'ok': True}
    if path == 'fetch':   # download a picture from the internet (AI pictures)
        src = paths.download(body['url'], int(body.get('minBytes', 0)))
        out = resolve(body['output']) if body.get('output') else src
        if out != src:
            import shutil
            shutil.copyfile(src, out)
        return {'ref': url_for(out)}
    if path == 'cutout':
        return {'ref': url_for(imaging.remove_background(resolve(body['input']), resolve(body['output'])))}
    if path == 'critter':
        return {'ref': url_for(imaging.draw_critter(body['kind'], body.get('color', '#F4A261'), resolve(body['output'])))}
    if path == 'frame':
        return {'ref': url_for(imaging.frame_at(resolve(body['video']), float(body.get('sec', 0)), resolve(body['output'])))}
    if path == 'duration':
        return {'seconds': imaging.duration_of(resolve(body['video']))}
    if path == 'thumbnail':
        return {'ref': url_for(imaging.make_thumbnail(body['spec'], resolve))}
    if path == 'exists':
        try:
            return {'exists': os.path.exists(resolve(body['ref']))}
        except ValueError:
            return {'exists': False}
    if path == 'delete':
        p = resolve(body['ref'])
        if any(os.path.abspath(p).lower().startswith(os.path.abspath(d).lower()) for d in FOLDERS.values()) and os.path.isfile(p):
            os.remove(p)
        return {'ok': True}
    if path == 'reveal':   # show the file in File Explorer
        p = resolve(body['ref']) if body.get('ref') else FOLDERS['videos']
        if os.path.isfile(p):
            subprocess.Popen(['explorer', '/select,', os.path.normpath(p)])
        else:
            os.startfile(os.path.normpath(p if os.path.isdir(p) else FOLDERS['videos']))
        return {'ok': True}
    if path == 'open':     # open a web page (YouTube Studio, Instagram, ...) in the normal browser
        url = body.get('url', '')
        if not re.match(r'^https://[\w.-]+(/|$)', url):
            raise ValueError('Bad link')
        webbrowser.open(url)
        return {'ok': True}
    raise ValueError('Unknown request: ' + path)


# ------------------------------------------------------------------ HTTP

class Handler(BaseHTTPRequestHandler):
    server_version = 'MiaStudio/1.0'

    def log_message(self, fmt, *args):  # quiet
        pass

    def _json(self, code, obj):
        data = json.dumps(obj).encode('utf8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if not u.path.startswith('/api/'):
            return self._json(404, {'error': 'Not found'})
        # a custom header: other web sites cannot send it without permission, so only the app can call us
        if self.headers.get('X-Mia') != '1':
            return self._json(403, {'error': 'Forbidden'})
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n) if n else b''
        try:
            if u.path == '/api/upload':
                q = urllib.parse.parse_qs(u.query)
                name = re.sub(r'[^\w.\-]', '_', (q.get('name') or ['file'])[0])[-80:] or 'file'
                out = os.path.join(FOLDERS['uploads'], f'{uuid.uuid4().hex[:8]}_{name}')
                with open(out, 'wb') as f:
                    f.write(raw)
                return self._json(200, {'ref': url_for(out)})
            body = json.loads(raw.decode('utf8') or '{}')
            return self._json(200, api(u.path[len('/api/'):], body))
        except Exception as e:  # noqa: BLE001 - message goes to the app
            traceback.print_exc()
            return self._json(400, {'error': str(e) or e.__class__.__name__})

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path.startswith('/api/'):
            if self.headers.get('X-Mia') != '1':
                return self._json(403, {'error': 'Forbidden'})
            try:
                return self._json(200, api(u.path[len('/api/'):], {}))
            except Exception as e:  # noqa: BLE001
                return self._json(400, {'error': str(e)})
        if u.path.startswith('/files/'):
            try:
                return self._file(resolve(urllib.parse.unquote(u.path)), cache=False)
            except ValueError:
                return self._json(404, {'error': 'Not found'})
        # the app itself
        rel = urllib.parse.unquote(u.path).lstrip('/')
        full = os.path.abspath(os.path.join(APP_DIR, rel))
        if not full.startswith(os.path.abspath(APP_DIR)):
            return self._json(404, {'error': 'Not found'})
        if os.path.isdir(full):
            full = os.path.join(full, 'index.html')
        if not os.path.exists(full) and os.path.exists(full + '.html'):
            full += '.html'
        if not os.path.exists(full):
            if '.' in os.path.basename(rel):
                return self._json(404, {'error': 'Not found'})
            # app screens like /project/abc are handled by the app
            full = os.path.join(APP_DIR, 'index.html')
            dyn = _dynamic_route(rel)
            if dyn:
                full = dyn
        return self._file(full, cache=not full.endswith('.html'))

    def _file(self, full, cache=True):
        if not os.path.isfile(full):
            return self._json(404, {'error': 'Not found'})
        ctype = mimetypes.guess_type(full)[0] or 'application/octet-stream'
        if full.endswith('.js'):
            ctype = 'text/javascript'
        size = os.path.getsize(full)
        if full.endswith('.html'):
            with open(full, 'rb') as f:
                data = f.read()
            data = data.replace(b'<head>', b'<head>' + MARK, 1) if b'<head>' in data else MARK + data
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(data)
            return
        start, end = 0, size - 1
        rng = self.headers.get('Range')
        m = re.match(r'bytes=(\d*)-(\d*)', rng or '')
        if m and size:
            if m.group(1):
                start = int(m.group(1))
                end = int(m.group(2)) if m.group(2) else size - 1
            else:
                start = max(0, size - int(m.group(2)))
            end = min(end, size - 1)
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        else:
            self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(end - start + 1 if size else 0))
        self.send_header('Cache-Control', 'public, max-age=86400' if cache else 'no-store')
        self.end_headers()
        if self.command == 'HEAD' or not size:
            return
        try:
            with open(full, 'rb') as f:
                f.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = f.read(min(256 * 1024, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass

    do_HEAD = do_GET


def _dynamic_route(rel):
    """Static export pages like project/[id].html for /project/abc."""
    parts = rel.strip('/').split('/')
    if len(parts) < 2:
        return None
    d = os.path.join(APP_DIR, *parts[:-1])
    if os.path.isdir(d):
        for name in os.listdir(d):
            if name.startswith('[') and name.endswith('].html'):
                return os.path.join(d, name)
    return None


def watchdog(httpd):
    """Closes the program a few minutes after the window is closed (and no video is being made)."""
    while True:
        time.sleep(15)
        if time.time() - last_seen[0] > IDLE_EXIT and not busy():
            httpd.shutdown()
            return


def main():
    import multiprocessing
    multiprocessing.freeze_support()
    mimetypes.add_type('font/ttf', '.ttf')
    mimetypes.add_type('application/wasm', '.wasm')
    httpd = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    httpd.daemon_threads = True
    if '--no-exit' not in sys.argv:
        threading.Thread(target=watchdog, args=(httpd,), daemon=True).start()
    print(f'Mia Studio is running at http://127.0.0.1:{PORT}  (videos are saved in {FOLDERS["videos"]})', flush=True)
    httpd.serve_forever()


if __name__ == '__main__':
    main()
