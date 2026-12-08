#!/usr/bin/env python3
"""Builds native/store/demo.icpal: a few generated pictures with palettes, groups and tags,
used by `ColorLibrary --screenshots` to make the App Store screenshots."""
import base64, io, json, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 1600, 1040
rng = np.random.default_rng(7); random.seed(7)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

def lerp(a, b, t): return a + (b - a) * t
def grad(stops, t):
    """stops: [(pos, (r,g,b))]; t: array 0..1 → HxWx3"""
    out = np.zeros(t.shape + (3,), np.float32)
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        m = (t >= p0) & (t <= p1); k = ((t - p0) / max(p1 - p0, 1e-6))[..., None]
        out[m] = lerp(np.array(c0, np.float32), np.array(c1, np.float32), k)[m]
    return out
def noise(scale, octaves=4):
    acc = np.zeros((H, W), np.float32); amp = 1
    for o in range(octaves):
        s = max(2, int(scale / 2 ** o))
        small = rng.random((H // s + 2, W // s + 2)).astype(np.float32)
        img = Image.fromarray((small * 255).astype(np.uint8)).resize((W + s, H + s), Image.BICUBIC)
        acc += amp * (np.asarray(img, np.float32)[:H, :W] / 255); amp *= .5
    return (acc - acc.min()) / (acc.max() - acc.min())
def img(a): return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def sunset():
    sky = grad([(0, (28, 36, 84)), (.35, (120, 62, 120)), (.55, (238, 112, 82)), (.62, (252, 196, 120)), (1, (252, 196, 120))], yy / H)
    horizon = .62 * H
    sea = grad([(0, (226, 120, 92)), (.15, (92, 64, 110)), (1, (18, 26, 58))], np.clip((yy - horizon) / (H - horizon), 0, 1))
    a = np.where((yy < horizon)[..., None], sky, sea)
    d = np.hypot(xx - W * .58, yy - horizon + 40)
    a = lerp(a, np.array([255, 226, 160], np.float32), np.clip(1 - (d - 70) / 260, 0, 1)[..., None] * .55)
    a[d < 70] = (255, 236, 190)
    ref = (yy > horizon) & (np.abs(xx - W * .58) < 90 * (1 + (yy - horizon) / 300)) & (np.sin(yy * .9) > .2)
    a[ref] = lerp(a[ref], np.array([255, 200, 140], np.float32), .6)
    bump = np.exp(-((xx - 180) / 380) ** 2)
    hill = horizon + 4 - (130 + 30 * noise(120, 3)) * bump
    a[(yy > hill) & (yy < horizon + 4) & (bump > .02)] = (24, 20, 40)
    return img(a).filter(ImageFilter.GaussianBlur(1.2))

def dunes():
    a = grad([(0, (96, 150, 205)), (.45, (196, 220, 232)), (1, (196, 220, 232))], yy / H)
    cols = [(230, 176, 112), (214, 142, 84), (190, 112, 66), (158, 82, 50)]
    for i, c in enumerate(cols):
        base = H * (.42 + i * .15)
        ridge = base - 70 * np.sin(xx / (260 - i * 30) + i * 1.7) - 40 * np.sin(xx / 90 + i)
        m = yy > ridge
        shade = np.clip((yy - ridge) / 260, 0, 1)[..., None]
        a[m] = lerp(np.array(c, np.float32), np.array(c, np.float32) * .72, shade)[m]
    return img(a + (noise(6, 2)[..., None] - .5) * 18).filter(ImageFilter.GaussianBlur(.8))

def alpine():
    a = grad([(0, (120, 170, 214)), (.5, (226, 236, 240)), (1, (226, 236, 240))], yy / H)
    layers = [((150, 168, 190), .38, 230), ((98, 120, 150), .5, 180), ((60, 82, 104), .6, 130)]
    for c, base, amp in layers:
        n = noise(240, 4)
        ridge = H * base - amp * (np.abs(np.sin(xx / 210 + base * 9)) + .6 * n)
        m = yy > ridge
        a[m] = c
        snow = m & (yy < ridge + 40 + 30 * n) & (ridge < H * base - amp * .6)
        a[snow] = lerp(a[snow], np.array([246, 248, 250], np.float32), .85)
    lake = yy > H * .7
    a[lake] = grad([(0, (70, 120, 140)), (1, (24, 58, 72))], (yy[lake] - H * .7) / (H * .3))
    trees = (yy > H * .62 + 50 * noise(30, 2)) & (yy < H * .72)
    a[trees] = (28, 64, 44)
    return img(a).filter(ImageFilter.GaussianBlur(.9))

def autumn():
    n1, n2 = noise(160, 5), noise(60, 4)
    t = np.clip(n1 * .8 + n2 * .3 - .05, 0, 1)
    a = grad([(0, (62, 32, 22)), (.3, (150, 46, 28)), (.5, (214, 96, 34)), (.7, (238, 168, 52)), (.85, (226, 204, 120)), (1, (120, 140, 70))], t)
    trunks = (np.sin(xx / 70 + 2 * noise(200, 2)) > .93)
    a[trunks] = lerp(a[trunks], np.array([40, 28, 24], np.float32), .8)
    return img(a).filter(ImageFilter.GaussianBlur(1.5))

def ceramics():
    im = Image.new('RGB', (W, H), (238, 230, 218)); d = ImageDraw.Draw(im)
    d.rectangle([0, H * .68, W, H], fill=(206, 190, 170))
    for x, y, r, c in [(420, 560, 220, (196, 98, 72)), (820, 520, 260, (92, 128, 120)), (1200, 600, 180, (228, 178, 86)),
                       (1040, 700, 120, (60, 72, 104)), (600, 740, 110, (232, 214, 196))]:
        d.ellipse([x - r, y - r * 1.1, x + r, y + r * .9], fill=c)
        d.ellipse([x - r * .6, y - r * .9, x + r * .2, y - r * .3], fill=tuple(min(255, int(v * 1.18)) for v in c))
    return im.filter(ImageFilter.GaussianBlur(2.5))

def sample(im, pts):
    a = np.asarray(im, np.float32); out = []
    for u, v in pts:
        x, y = int(u * W), int(v * H); r, g, b = a[max(0, y - 2):y + 3, max(0, x - 2):x + 3].reshape(-1, 3).mean(0)
        out.append({'r': int(r), 'g': int(g), 'b': int(b), 'u': u, 'v': v})
    return out

pics = [
    ('Coastal sunset.png', sunset(), 'Landscapes', ['warm', 'sunset', 'sea'],
     [('Golden hour', [(.58, .43), (.3, .55), (.5, .3), (.15, .1), (.58, .75), (.1, .58)]),
      ('Dusk', [(.8, .05), (.5, .2), (.9, .9), (.3, .95)])]),
    ('Desert dunes.png', dunes(), 'Landscapes', ['warm', 'desert'],
     [('Sand', [(.2, .5), (.6, .62), (.4, .78), (.8, .93), (.5, .1)])]),
    ('Alpine lake.png', alpine(), 'Landscapes', ['cool', 'mountains'],
     [('Glacier', [(.5, .08), (.3, .4), (.62, .5), (.5, .66), (.4, .8), (.7, .95)])]),
    ('Autumn canopy.png', autumn(), 'Textures', ['warm', 'autumn'],
     [('Leaves', [(.2, .3), (.5, .5), (.7, .2), (.35, .8), (.85, .7)])]),
    ('Ceramics.png', ceramics(), 'Textures', ['studio', 'pastel'],
     [('Glazes', [(.26, .52), (.51, .48), (.75, .6), (.65, .68), (.38, .72), (.1, .2)])]),
]
images = []
for name, im, group, tags, pals in pics:
    buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
    images.append({'id': name, 'name': name, 'origW': W, 'origH': H, 'w': W, 'h': H, 'created': 0, 'tags': tags, 'group': group,
                   'palettes': [{'alias': a, 'colors': sample(im, p)} for a, p in pals], 'type': 'image/png',
                   'data': base64.b64encode(buf.getvalue()).decode()})
out = os.path.join(os.path.dirname(__file__), 'demo.icpal')
json.dump({'format': 'icpal', 'version': 1, 'contains': 'both', 'images': images}, open(out, 'w'))
print('wrote', out, os.path.getsize(out) // 1024, 'KB')
