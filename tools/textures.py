"""Surface pictures for the city, from Poly Haven (CC0): one tall picture with all colours, one with all bumps and roughness.
Each layer is a 512 pixel tile; src/city.js cuts them apart again. Run: python tools/textures.py"""
import io, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
CACHE = os.path.expanduser('~/work/ph')
SIZE = 512
# in the order of the surfaces in tools/city.py: texture, metres one tile covers
LAYERS = [('asphalt_04', 4.), ('concrete_pavement_02', 1.8), ('leafy_grass', 2.4), ('dirt', 2.6), ('painted_plaster_wall', 2.), ('concrete_wall_008', 2.7), ('brick_wall_006', 3.), ('blue_metal_plate', 2.5),
          ('weathered_planks', 2.), ('tarred_gravel', 2.2), (None, 1.), (None, 1.), ('concrete_floor_02', 4.), ('corrugated_iron_02', 2.7)]


def fetch(url):
    path = os.path.join(CACHE, url.split('/')[-1])
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ninth-block-game'}), timeout=60).read()
        with open(path, 'wb') as f:
            f.write(data)
    return path


def files(slug):
    path = os.path.join(CACHE, slug + '.json')
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        with open(path, 'wb') as f:
            f.write(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/' + slug, headers={'User-Agent': 'ninth-block-game'}), timeout=60).read())
    return json.load(open(path))


def layer(slug):
    f = files(slug)
    pick = lambda *names: next(f[n]['1k']['jpg']['url'] for n in names if n in f)
    col, nor, rough = (Image.open(fetch(u)) for u in (pick('Diffuse', 'diff', 'Color'), pick('nor_gl'), pick('Rough', 'rough')))
    small = lambda im, mode: np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), float)
    c = small(col, 'RGB')
    n = small(nor, 'RGB')
    r = small(rough, 'L')
    # even out light and dark areas so the tile does not show from far away
    from scipy.ndimage import gaussian_filter
    for k in range(3):
        low = gaussian_filter(c[:, :, k], SIZE / 9, mode='wrap')
        c[:, :, k] = np.clip(c[:, :, k] - (low - low.mean()) * .8, 0, 255)
    n[:, :, 2] = r
    return c, n


if __name__ == '__main__':
    with ThreadPoolExecutor(6) as ex:
        got = list(ex.map(lambda l: layer(l[0]) if l[0] else None, LAYERS))
    rng = np.random.default_rng(1)
    C, N, info = [], [], []
    for (slug, metres), g in zip(LAYERS, got):
        if g is None:
            c = np.full((SIZE, SIZE, 3), 186.) + rng.normal(0, 3, (SIZE, SIZE, 1))
            n = np.dstack([np.full((SIZE, SIZE), 128.), np.full((SIZE, SIZE), 128.), np.full((SIZE, SIZE), 150.)])
        else:
            c, n = g
        lin = np.where(c / 255 <= .04045, c / 255 / 12.92, ((c / 255 + .055) / 1.055) ** 2.4)
        C.append(c); N.append(n)
        info.append({'m': metres, 'mean': [round(float(x), 4) for x in lin.reshape(-1, 3).mean(0)], 'rough': round(float(n[:, :, 2].mean() / 255), 3)})
    to = lambda L: Image.fromarray(np.clip(np.round(np.concatenate(L)), 0, 255).astype(np.uint8))
    to(C).save(os.path.join(OUT, 'surface_c.webp'), quality=82, method=6)
    to(N).save(os.path.join(OUT, 'surface_n.webp'), quality=88, method=6)
    json.dump({'size': SIZE, 'layers': info}, open(os.path.join(OUT, 'surface.json'), 'w'), separators=(',', ':'))
    print('TEXTURES', [os.path.getsize(os.path.join(OUT, 'surface_%s.webp' % k)) // 1024 for k in 'cn'], 'KB', info)
