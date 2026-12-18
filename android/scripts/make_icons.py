"""Generate Android launcher icons from the same artwork as the Windows desktop icon.

Outputs:
  res/mipmap-<dpi>/ic_launcher.png              legacy launcher icon (full rounded square)
  res/mipmap-<dpi>/ic_launcher_foreground.png   adaptive icon foreground (transparent, safe-zone sized)
  res/mipmap-anydpi-v26/ic_launcher.xml         adaptive icon (Android 8+)
  res/values/colors.xml                         adaptive icon background color
"""
from PIL import Image, ImageDraw
import os

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
res = os.path.join(here, 'res')
root = os.path.dirname(here)
win_icon = os.path.join(root, 'windows', 'build', 'icon.png')

LEGACY = {
    'mdpi': 48,
    'hdpi': 72,
    'xhdpi': 96,
    'xxhdpi': 144,
    'xxxhdpi': 192,
}
FOREGROUND = {
    'mdpi': 108,
    'hdpi': 162,
    'xhdpi': 216,
    'xxhdpi': 324,
    'xxxhdpi': 432,
}

for d in LEGACY:
    os.makedirs(os.path.join(res, f'mipmap-{d}'), exist_ok=True)
os.makedirs(os.path.join(res, 'mipmap-anydpi-v26'), exist_ok=True)
os.makedirs(os.path.join(res, 'values'), exist_ok=True)


def draw_graphics():
    """Draw the teleprompter lines + play accent in the 256px coordinate space (transparent bg)."""
    img = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, (x0, x1, y) in enumerate([(52, 204, 86), (52, 184, 120), (52, 204, 154), (52, 142, 188)]):
        alpha = 255 if i == 0 else (150 if i == 1 else 110)
        d.rounded_rectangle([x0, y - 7, x1, y + 7], radius=7, fill=(74, 222, 128, alpha))
    d.polygon([(176, 74), (214, 96), (176, 118)], fill=(74, 158, 255, 255))
    return img


def draw_legacy(size):
    if os.path.exists(win_icon):
        src = Image.open(win_icon).convert('RGBA')
    else:
        src = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
        d = ImageDraw.Draw(src)
        d.rounded_rectangle([8, 8, 248, 248], radius=52, fill=(16, 18, 20, 255), outline=(46, 120, 80, 255), width=6)
        src.alpha_composite(draw_graphics())
    return src.resize((size, size), Image.LANCZOS)


def draw_foreground(size):
    # Adaptive icons: 108dp canvas, visible safe zone is the central ~66dp (61%).
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    content = round(size * 0.60)
    art = draw_graphics().resize((content, content), Image.LANCZOS)
    off = (size - content) // 2
    canvas.alpha_composite(art, (off, off))
    return canvas


for d, size in LEGACY.items():
    draw_legacy(size).save(os.path.join(res, f'mipmap-{d}', 'ic_launcher.png'))
for d, size in FOREGROUND.items():
    draw_foreground(size).save(os.path.join(res, f'mipmap-{d}', 'ic_launcher_foreground.png'))

with open(os.path.join(res, 'values', 'colors.xml'), 'w', encoding='utf-8') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n'
            '<resources>\n'
            '    <color name="ic_launcher_background">#101214</color>\n'
            '</resources>\n')

adaptive = ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/ic_launcher_background"/>\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
            '</adaptive-icon>\n')
for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    with open(os.path.join(res, 'mipmap-anydpi-v26', name), 'w', encoding='utf-8') as f:
        f.write(adaptive)

print('Android icons written to', res)
