from PIL import Image, ImageDraw
import os

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
build = os.path.join(root, 'build')
os.makedirs(build, exist_ok=True)
size = 256
img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([8, 8, 248, 248], radius=52, fill=(16, 18, 20, 255), outline=(46, 120, 80, 255), width=6)
for i, (x0, x1, y) in enumerate([(52, 204, 86), (52, 184, 120), (52, 204, 154), (52, 142, 188)]):
    alpha = 255 if i == 0 else (150 if i == 1 else 110)
    d.rounded_rectangle([x0, y - 7, x1, y + 7], radius=7, fill=(74, 222, 128, alpha))
d.polygon([(176, 74), (214, 96), (176, 118)], fill=(74, 158, 255, 255))
img.save(os.path.join(build, 'icon.png'))
sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
img.save(os.path.join(build, 'icon.ico'), format='ICO', sizes=sizes)
print('icon ok', os.path.getsize(os.path.join(build, 'icon.ico')))
