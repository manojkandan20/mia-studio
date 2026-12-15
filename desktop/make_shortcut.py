"""Creates the "Mia Studio" desktop and Start menu shortcuts (and checks the video engine works)."""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from mia.tools import ensure_icu  # noqa: E402

ensure_icu()
# quick self-test: draw a frame with Hindi text
import skia  # noqa: E402

from mia import text  # noqa: E402

surf = skia.Surface(200, 80)
text.draw(surf.getCanvas(), 'Mia नमस्ते', 10, 50, 30, 0xFFFFFFFF)
print('  Video engine: OK')

# icon
ico = os.path.join(HERE, 'mia.ico')
if not os.path.exists(ico):
    from PIL import Image
    src = os.path.join(HERE, '..', 'assets', 'icon.png')
    if os.path.exists(src):
        Image.open(src).convert('RGBA').save(ico, sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

pyw = os.path.join(os.path.dirname(sys.executable), 'pythonw.exe')
if not os.path.exists(pyw):
    pyw = sys.executable
target = os.path.join(HERE, 'MiaStudio.pyw')


def shortcut(path):
    ps = (
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:MIA_LNK);"
        "$s.TargetPath=$env:MIA_PYW; $s.Arguments='\"'+$env:MIA_TARGET+'\"'; $s.WorkingDirectory=$env:MIA_DIR;"
        "$s.Description='Make cartoon stories and videos'; if (Test-Path $env:MIA_ICO) { $s.IconLocation=$env:MIA_ICO };"
        "$s.Save()"
    )
    env = dict(os.environ, MIA_LNK=path, MIA_PYW=pyw, MIA_TARGET=target, MIA_DIR=HERE, MIA_ICO=ico)
    subprocess.run(['powershell', '-NoProfile', '-Command', ps], check=True, env=env)


desktop = subprocess.run(['powershell', '-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"],
                         capture_output=True, text=True).stdout.strip() or os.path.join(os.path.expanduser('~'), 'Desktop')
shortcut(os.path.join(desktop, 'Mia Studio.lnk'))
start = os.path.join(os.environ.get('APPDATA', ''), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
if os.path.isdir(start):
    shortcut(os.path.join(start, 'Mia Studio.lnk'))
print('  Shortcut: "Mia Studio" is on your desktop and in the Start menu.')
