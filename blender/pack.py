"""Comprime i render nei file del gioco (jpg sfondo, png maschera/ombra a 8 bit, atlas) e copia la mappa in js."""
import sys, os, json
from PIL import Image, ImageFilter
src, dst = sys.argv[1:3]; os.makedirs(dst, exist_ok=True)
for n in ('corto_giorno', 'giardino_giorno', 'corto_tramonto', 'giardino_notte'):
    Image.open(f'{src}/{n}_bg.png').convert('RGB').save(f'{dst}/{n}.jpg', quality=88, optimize=True, progressive=True)
    a = Image.open(f'{src}/{n}_mask.png').getchannel('A'); w = Image.new('RGBA', a.size, (255, 255, 255, 0)); w.putalpha(a); w.save(f'{dst}/{n}_mask.png', optimize=True)
    Image.open(f'{src}/{n}_shade.png').convert('L').resize((400, 300), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2)).save(f'{dst}/{n}_shade.png', optimize=True)
im = Image.open(f'{src}/cars.png'); im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=0).save(f'{dst}/cars.png', optimize=True) if 0 else im.save(f'{dst}/cars.webp', quality=92, method=6)
m = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../map/map.json'))); open(f'{dst}/map.js', 'w').write('window.MAP = ' + json.dumps(m, separators=(',', ':')) + ';\n')
print({f: os.path.getsize(f'{dst}/{f}') // 1024 for f in os.listdir(dst)})
