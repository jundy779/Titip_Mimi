"""Ikon aplikasi, splash, dan ikon web dari gambar Mimi (assets/mimi/v1/welcome.webp).
Jalankan dari akar repo: python3 mobile/tool/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
RES = ROOT / 'mobile/android/app/src/main/res'
MIMI = Image.open(ROOT / 'assets/mimi/v1/welcome.webp').convert('RGBA')
MIMI = MIMI.crop(MIMI.getbbox())
PINK = (249, 222, 228, 255)      # latar ikon, senada web
PLUM = (36, 28, 35, 255)         # latar splash mode gelap (scaffold gelap aplikasi)

def place(size, scale, bg=None, circle=False):
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    if bg:
        d = ImageDraw.Draw(canvas)
        if circle: d.ellipse((0, 0, size - 1, size - 1), fill=bg)
        else: d.rectangle((0, 0, size, size), fill=bg)
    w = int(size * scale)
    h = int(w * MIMI.height / MIMI.width)
    if h > w: h = w; w = int(h * MIMI.width / MIMI.height)
    m = MIMI.resize((w, h), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - w) // 2, (size - h) // 2))
    return canvas

def rounded(img, r):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.size[0] - 1, img.size[1] - 1), r, fill=255)
    out = Image.new('RGBA', img.size, (0, 0, 0, 0)); out.paste(img, (0, 0), mask); return out

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for name, k in dens.items():
    d = RES / f'mipmap-{name}'; d.mkdir(exist_ok=True)
    s = int(48 * k)
    rounded(place(s, 0.82, PINK), int(s * 0.22)).save(d / 'ic_launcher.png')
    place(s, 0.78, PINK, circle=True).save(d / 'ic_launcher_round.png')
    # Adaptive icon: kanvas 108dp, isi aman 66dp di tengah.
    place(int(108 * k), 0.62).save(d / 'ic_launcher_foreground.png')

any_ = RES / 'mipmap-anydpi-v26'; any_.mkdir(exist_ok=True)
xml = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
'''
(any_ / 'ic_launcher.xml').write_text(xml)
(any_ / 'ic_launcher_round.xml').write_text(xml)

# Splash: gambar Mimi di tengah (Android 11 ke bawah) dan ikon splash Android 12+ (288dp, isi dalam lingkaran 192dp).
nodpi = RES / 'drawable-nodpi'; nodpi.mkdir(exist_ok=True)
place(480, 1.0).save(nodpi / 'splash_mimi.png')
place(864, 0.58).save(nodpi / 'splash_icon.png')

# Web: ikon tab, layar utama HP, dan manifest.
pub = ROOT / 'public'
rounded(place(512, 0.82, PINK), 112).save(pub / 'icon-512.png')
rounded(place(192, 0.82, PINK), 42).save(pub / 'icon-192.png')
place(180, 0.82, PINK).save(pub / 'apple-touch-icon.png')
place(512, 0.62, PINK).save(pub / 'icon-maskable-512.png')
print('ikon dibuat')
