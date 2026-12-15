"""Opens Mia Studio for Windows: starts the video maker (if it is not running) and opens the app window."""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('MIA_PORT', '8770'))
URL = f'http://127.0.0.1:{PORT}/'
LOG_DIR = os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'MiaStudio')


def running():
    try:
        req = urllib.request.Request(URL + 'api/ping', data=b'{}', method='POST', headers={'X-Mia': '1', 'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=2) as r:
            return json.loads(r.read()).get('ok') is True
    except Exception:
        return False


def start_server():
    os.makedirs(LOG_DIR, exist_ok=True)
    log = open(os.path.join(LOG_DIR, 'mia-studio.log'), 'a', encoding='utf8')
    exe = sys.executable
    if exe.lower().endswith('python.exe') and os.path.exists(exe[:-10] + 'pythonw.exe'):
        exe = exe[:-10] + 'pythonw.exe'
    subprocess.Popen([exe, os.path.join(HERE, 'server.py')], cwd=HERE, stdout=log, stderr=log,
                     creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'DETACHED_PROCESS', 0))


def edge():
    for base in (os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)'), os.environ.get('ProgramFiles', r'C:\Program Files'),
                 os.environ.get('LOCALAPPDATA', '')):
        p = os.path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
        if os.path.exists(p):
            return p
    return shutil.which('msedge')


def main():
    if not running():
        start_server()
        for _ in range(120):
            time.sleep(0.25)
            if running():
                break
        else:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, 'Mia Studio could not start. Please run setup.bat again.\n\nDetails are in:\n'
                                             + os.path.join(LOG_DIR, 'mia-studio.log'), 'Mia Studio', 0x10)
            return
    e = edge()
    if e:
        # an app window of its own (no tabs or address bar), with its own saved projects
        profile = os.path.join(LOG_DIR, 'window')
        subprocess.Popen([e, f'--app={URL}', '--window-size=1280,900', f'--user-data-dir={profile}', '--no-first-run'])
    else:
        webbrowser.open(URL)


if __name__ == '__main__':
    main()
