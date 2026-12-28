"""Renders the sign atlas and the mural from Blender text objects (Cycles, emission only)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
reset()
sc = bpy.context.scene
FD = os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'fonts')


def font(*c):
    for p in c:
        try:
            if os.path.exists(p):
                return bpy.data.fonts.load(p, check_existing=True)
        except RuntimeError:
            pass
    return bpy.data.fonts.load(os.path.join(FD, 'Inter.woff2'))


D = '/usr/share/fonts/truetype/'
SANS = font(D + 'liberation/LiberationSans-Bold.ttf', D + 'freefont/FreeSansBold.ttf')
SERIF = font(D + 'liberation/LiberationSerif-Bold.ttf', D + 'dejavu/DejaVuSerif-Bold.ttf')
MONO = font(D + 'dejavu/DejaVuSansMono-Bold.ttf')
items = []


def lin(c):
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def emit(c):
    m = bpy.data.materials.new('e')
    nt = m.node_tree
    nt.nodes.clear()
    e, o = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial')
    e.inputs['Color'].default_value = (*lin(c), 1)
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def add(ob, alb, em):
    ob.data.materials.append(emit(alb))
    items.append((ob, ob.data.materials[0], emit(em)))
    sc.collection.objects.link(ob)


def rect(x, y, w, h, z, alb, em=(0, 0, 0)):
    me = bpy.data.meshes.new('r')
    me.from_pydata([(x, y, z), (x + w, y, z), (x + w, y + h, z), (x, y + h, z)], [], [(0, 1, 2, 3)])
    add(bpy.data.objects.new('r', me), alb, em)


def disc(x, y, r, z, alb, em=(0, 0, 0)):
    me = bpy.data.meshes.new('d')
    me.from_pydata([(x + r * math.cos(a), y + r * math.sin(a), z) for a in [2 * math.pi * i / 64 for i in range(64)]], [], [tuple(range(64))])
    add(bpy.data.objects.new('d', me), alb, em)


def label(s, cx, cy, w, h, z, f, alb, em=(0, 0, 0), space=1.0):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.font, cu.align_x, cu.align_y, cu.space_character = s, f, 'CENTER', 'CENTER', space
    ob = bpy.data.objects.new('t', cu)
    add(ob, alb, em)
    bpy.context.view_layer.update()
    k = min(w / max(ob.dimensions.x, 1e-3), h / max(ob.dimensions.y, 1e-3))
    ob.scale = (k, k, 1)
    ob.location = (0, 0, z)
    bpy.context.view_layer.update()
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    ob.location.x = cx - (min(b.x for b in bb) + max(b.x for b in bb)) / 2
    ob.location.y = cy - (min(b.y for b in bb) + max(b.y for b in bb)) / 2


CR, W, K = (.95, .90, .78), (.93, .93, .91), (.06, .06, .07)
# text, font, background, foreground, background glow, text glow, letter spacing, border
S = [("MAGS' DINER", SERIF, (.55, .07, .06), CR, .10, 1., 1.05, CR), ('LUCKY 9 PAWN', SANS, (.05, .20, .13), (.96, .78, .22), .05, 1., 1.02, (.96, .78, .22)),
     ('HOTEL MERIDIAN', SERIF, (.06, .09, .19), (.88, .72, .40), .04, .9, 1.12, None), ('KESTREL TRUST', SANS, (.12, .13, .14), W, .0, 1., 1.25, None),
     ('VOLT GARAGE', SANS, (.93, .72, .08), K, .55, 0, 1.0, K), ('DOCKLINE STORAGE', SANS, (.19, .28, .36), W, .02, .5, 1.05, None),
     ('NOODLE NINE', SANS, (.05, .04, .06), (1, .32, .62), 0, 1.2, 1.1, (.30, .85, .95)), ('24H LAUNDROMAT', SANS, (.90, .92, .93), (.10, .32, .62), .75, .2, 1.0, None),
     ("ROY'S BARBER", SERIF, (.35, .07, .09), CR, .05, .8, 1.05, None), ('DELI + LIQUOR', SANS, (.08, .33, .17), W, .35, .9, 1.05, W),
     ('NORTHSIDE PHARMACY', SANS, (.93, .94, .93), (.07, .45, .25), .75, .3, 1.0, None), ('FOR LEASE', SANS, (.80, .76, .66), K, 0, 0, 1.1, K)]
for i, (t, f, bg, fg, gb, gf, sp, bd) in enumerate(S):
    x, y = (i % 2) * 5.12, 10.24 - (i // 2 + 1) * 1.28
    rect(x, y, 5.12, 1.28, 0, bg, tuple(q * gb for q in bg))
    if bd:
        for a in ((x + .08, y + .08, 4.96, .035), (x + .08, y + 1.165, 4.96, .035), (x + .08, y + .08, .035, 1.12), (x + 5.005, y + .08, .035, 1.12)):
            rect(*a, .1, bd, tuple(min(1, q * gf) for q in bd))
    label(t, x + 2.56, y + .64, 4.45, .66, .2, f, fg, tuple(min(1, q * gf) for q in fg), sp)
# billboards and the vertical hotel blade
rect(0, 0, 4.48, 2.56, 0, (.62, .06, .08), (.40, .03, .04))
disc(3.5, 1.28, .95, .1, (.86, .20, .16), (.6, .12, .1))
label('SOLACE', 1.9, 1.62, 3.0, .8, .2, SANS, W, W)
label('COLD. CLEAR. LATE.', 1.6, .72, 2.5, .26, .2, SANS, CR, (.7, .65, .5))
rect(4.48, 0, 4.48, 2.56, 0, (.05, .08, .12), (.02, .04, .07))
rect(4.48, .55, 4.48, .05, .1, (.95, .55, .15), (.95, .5, .1))
label('VANTA', 6.7, 1.75, 3.2, .85, .2, SANS, W, W, 1.3)
label('OWN THE NIGHT', 6.7, .95, 2.6, .26, .2, SANS, (.95, .60, .20), (.95, .55, .15), 1.2)
label('NORTHSIDE MOTORS  -  EXIT 9', 6.7, .28, 2.8, .18, .2, SANS, (.6, .65, .7), (.3, .33, .36))
rect(8.96, 0, 1.28, 2.56, 0, (.06, .09, .19), (.02, .03, .07))
for i, ch in enumerate('HOTEL'):
    label(ch, 9.60, 2.30 - i * .51, .62, .40, .2, SANS, (1, .45, .35), (1, .28, .18))
# mural, drawn to the right of the atlas
X = 20.
for i in range(24):
    t = i / 23
    a, b = np.array([.93, .50, .25]), np.array([.10, .30, .40])
    rect(X, i * 5.12 / 24, 10.24, 5.12 / 24 + .01, 0, tuple(a * (1 - t) ** 1.2 + b * (1 - (1 - t) ** 1.2)))
disc(X + 2.75, 2.75, 1.75, .1, (.98, .80, .46))
label('9', X + 2.75, 2.85, 1.6, 2.2, .2, SERIF, (.08, .22, .29))
R = rng(200)
x = 0
while x < 10.24:
    w, h = R.uniform(.35, .9), R.uniform(.5, 1.35)
    rect(X + x, 0, w, h, .3, (.06, .15, .20))
    for _ in range(int(h * 5)):
        rect(X + x + R.uniform(.06, w - .12), R.uniform(.15, h - .1), .06, .09, .4, (.98, .78, .40))
    x += w
label('ELI', X + 7.3, 3.35, 3.7, 1.75, .5, SANS, (.97, .93, .82), space=1.1)
label('KEPT THE LIGHTS ON', X + 7.3, 2.05, 3.9, .34, .5, SANS, (.97, .93, .82), space=1.1)
label('NINTH BLOCK  2003 - 2026', X + 7.3, 1.58, 3.0, .22, .5, SANS, (.98, .80, .46), space=1.1)

cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
cam.data.type = 'ORTHO'
sc.collection.objects.link(cam)
sc.camera = cam
sc.world = bpy.data.worlds.new('w')
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = 24, False, 0
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'


def shot(path, cx, cy, w, h, scale, glow):
    for ob, a, e in items:
        ob.data.materials[0] = e if glow else a
    cam.location, cam.data.ortho_scale = (cx, cy, 10), scale
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = os.path.join(TEX, path)
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(os.path.join(TEX, path))
    return np.array(im.pixels[:], np.float32).reshape(h, w, 4)[..., :3]


a = shot('_signs_a.png', 5.12, 5.12, 1024, 1024, 10.24, False)
e = shot('_signs_e.png', 5.12, 5.12, 1024, 1024, 10.24, True)
g = fbm(1024, 201, 1.8, 2, 200, 3., .6)
save_tex('signs_a', a * (1 - .22 * smooth(.55, .85, g))[..., None])
save_tex('signs_e', e)
m = shot('_mural.png', X + 5.12, 2.56, 1024, 512, 10.24, False)
im = bpy.data.images.load(os.path.join(TEX, 'brick_a.jpg'))
b = np.array(im.pixels[:], np.float32).reshape(1024, 1024, 4)[..., :3].mean(-1)
yi, xi = (np.arange(512) * 5) % 1024, (np.arange(1024) * 5) % 1024
bl = b[yi][:, xi] / b.mean()
wear = smooth(.60, .74, fbm(1024, 202, 1.7, 2, 120))[:512]
brk = np.array(im.pixels[:], np.float32).reshape(1024, 1024, 4)[..., :3][yi][:, xi]
m = m * (.55 + .45 * np.clip(bl, .4, 1.4))[..., None]
save_tex('mural_a', m * (1 - .65 * wear)[..., None] + brk * (.65 * wear)[..., None])
print('SIGNS_DONE')
