"""Compare two PNGs: prints the largest and mean per-channel difference (0-255) and the share of pixels that differ by more than 2.
usage: python tools/image_diff.py a.png b.png   (needs Pillow)"""
import sys
from PIL import Image, ImageChops
a, b = Image.open(sys.argv[1]).convert('RGB'), Image.open(sys.argv[2]).convert('RGB')
if a.size != b.size: sys.exit(f'sizes differ {a.size} {b.size}')
d = ImageChops.difference(a, b)
px = list(d.getdata())
mx = max(max(p) for p in px); mean = sum(sum(p) for p in px) / (3 * len(px))
over2 = sum(1 for p in px if max(p) > 2) / len(px)
print(f'max diff {mx}, mean diff {mean:.4f}, pixels differing by more than 2: {over2 * 100:.3f} %')
