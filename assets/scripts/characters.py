"""The cast: builds every person, the shared rig and the animation clips, then exports characters.blend and characters.glb."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bodies import *
import bodies

reset()
BODY = material('body', base='body_a.jpg', normal='body_n.jpg', orm='body_o.jpg')
ONE = [(0, 1), (2, 1)]
M = dict(wx=ONE, wy=ONE, leg=ONE, brush=[(.075, 1.33, .06, .06, -.006)])
F = dict(wx=[(.80, 1.0), (.93, 1.0), (1.02, .93), (1.10, .86), (1.20, .87), (1.30, .89), (1.38, .89), (1.45, .88), (1.50, .88), (1.53, .90)],
         wy=[(.93, 1.0), (1.10, .88), (1.30, .88), (1.53, .90)], leg=[(.1, .88), (.35, .90), (.5, .92), (.9, 1.02)],
         brush=[(.066, 1.285, .048, .055, -.034), (.075, .89, .07, .07, .018)], arm=.84, hand=.90)
fface = dict(jaw=.92, nose=.84, brow=.45, chin=.80, neck=.84, eye=1.16, lips=1.25, lipc=(.90, .74, .76), long=.97, gaunt=.8, lash=.08)
t = lin

CAST = {
    'cal': dict(M, lod=0, skin=(.80, .61, .50), face=dict(stubble=.42, jaw=1.05, chin=1.15, gaunt=1.25, brow=1.2), hair=dict(style='short', tint=(.20, .145, .11), seed=4),
                top=dict(kind='jacket', cell='g0', tint=(.34, .245, .19), grow=.013, hem=.925, gap=[(.92, .040), (1.10, .036), (1.35, .050), (1.50, .100), (1.53, .13)]),
                inner=dict(cell='g7', tint=(.60, .60, .58)), sleeve=dict(cell='g0', tint=(.34, .245, .19), grow=.007), legs=dict(cell='jeans', tint=(.40, .48, .62)), shoe=(.30, .21, .15), boot=True),
    'mags': dict(F, lod=0, skin=(.47, .32, .24), face=dict(fface, jaw=1.0, long=1.0, neck=.94, nwid=1.25, nose=.9, cheek=1.6, gaunt=.2, eye=1.0, lipc=(.97, .82, .80)), hair=dict(style='bun', tint=(.62, .60, .58), seed=8),
                 wx=[(.80, 1.06), (.93, 1.06), (1.10, 1.02), (1.20, 1.0), (1.30, .98), (1.45, .92), (1.53, .95)], wy=[(.93, 1.08), (1.10, 1.10), (1.30, 1.04), (1.53, .95)],
                 brush=[(.066, 1.265, .056, .062, -.044), (0, 1.07, .12, .09, -.022), (.075, .89, .08, .08, .026)], arm=.97,
                 top=dict(kind='cardigan', cell='g5', tint=(.52, .24, .32), grow=.013, hem=.88, gap=[(.88, .125), (1.10, .105), (1.35, .070), (1.50, .100), (1.53, .13)]),
                 inner=dict(cell='g3', tint=(.88, .86, .80)), apron=(.30, .46, .44), sleeve=dict(cell='sleeve', tint=(.52, .24, .32), grow=.008), legs=dict(cell='slacks', tint=(.24, .24, .27)), shoe=(.16, .15, .15)),
    'vin': dict(M, lod=0, skin=(.82, .62, .52), face=dict(jaw=1.08, chin=1.2, long=1.03, nose=1.15, gaunt=.9, brow=1.3, neck=1.08, cheek=1.2), hair=dict(style='slick', tint=(.60, .60, .60), seed=6),
                wx=[(.8, 1.0), (1.0, 1.06), (1.1, 1.10), (1.25, 1.03), (1.4, 1.0)], wy=[(.9, 1.02), (1.1, 1.10), (1.3, 1.03), (1.5, 1.0)], brush=[(0, 1.07, .13, .11, -.030), (.075, 1.33, .06, .06, -.006)],
                top=dict(kind='suit', cell='g1', tint=(.235, .245, .285), grow=.012, hem=.84, gap=[(.84, .020), (.98, .002), (1.13, .002), (1.30, .040), (1.45, .078), (1.53, .125)]),
                inner=dict(cell='g3', tint=(.90, .90, .92)), tie=(.45, .07, .08), sleeve=dict(cell='sleeve', tint=(.225, .235, .275), grow=.005), legs=dict(cell='slacks', tint=(.235, .245, .285)), shoe=(.10, .08, .075)),
    'rourke': dict(F, lod=0, skin=(.70, .52, .41), face=dict(fface, cheek=1.3, gaunt=1.2, nose=.92, eye=1.06), hair=dict(style='pony', tint=(.15, .12, .11), seed=9),
                   top=dict(kind='coat', cell='g4', tint=(.70, .58, .42), grow=.016, hem=.53), sleeve=dict(cell='sleeve', tint=(.70, .58, .42), grow=.011),
                   collar=(.66, .54, .39), legs=dict(cell='slacks', tint=(.22, .22, .25)), shoe=(.14, .11, .10)),
    'thug_a': dict(M, lod=1, skin=(.76, .57, .46), face=dict(jaw=1.04), hair=dict(style='hood', tint=(.26, .30, .27)), mask=(.42, .09, .08),
                   top=dict(kind='closed', cell='g2', tint=(.26, .30, .27), grow=.016, hem=.90, puff=.006), sleeve=dict(cell='sleeve', tint=(.25, .29, .26), grow=.009), legs=dict(cell='jeans', tint=(.27, .27, .30)), shoe=(.70, .70, .68)),
    'thug_b': dict(M, lod=1, skin=(.56, .38, .29), face=dict(jaw=1.1, stubble=.40, nose=1.1, nwid=1.2), hair=dict(style='beanie', tint=(.24, .23, .23)),
                   wx=[(.8, 1.0), (1.1, 1.08), (1.4, 1.04)], wy=[(.8, 1.0), (1.1, 1.12), (1.5, 1.03)],
                   top=dict(kind='closed', cell='g6', tint=(.58, .25, .13), grow=.026, hem=.93, puff=.004), sleeve=dict(cell='sleeve', tint=(.42, .42, .44), grow=.006), legs=dict(cell='slacks', tint=(.36, .33, .26)), shoe=(.22, .16, .11), boot=True),
    'civ_m1': dict(M, lod=1, skin=(.82, .64, .54), face=dict(), hair=dict(style='short', tint=(.40, .30, .22), seed=12),
                   top=dict(kind='closed', cell='g3', tint=(.80, .82, .86), grow=.006, hem=.91), collar=(.80, .82, .86), sleeve=dict(cell='sleeve', tint=(.80, .82, .86), grow=.004), legs=dict(cell='slacks', tint=(.56, .53, .48)), shoe=(.36, .26, .20)),
    'civ_m2': dict(M, lod=1, skin=(.60, .42, .32), face=dict(nwid=1.2, lips=1.2), hair=dict(style='cap', tint=(.62, .24, .20), under=(.12, .09, .08)),
                   top=dict(kind='closed', cell='g2', tint=(.70, .70, .72), grow=.016, hem=.90, puff=.006), roll=(.66, .66, .68), sleeve=dict(cell='sleeve', tint=(.70, .70, .72), grow=.009), legs=dict(cell='jeans', tint=(.50, .56, .66)), shoe=(.80, .80, .78)),
    'civ_f1': dict(F, lod=1, skin=(.84, .66, .56), face=dict(fface), hair=dict(style='long', tint=(.42, .28, .18), seed=14),
                   top=dict(kind='closed', cell='g7', tint=(.78, .62, .58), grow=.005, hem=.90), sleeve=dict(cell='sleeve', tint=(.78, .62, .58), grow=.003), legs=dict(cell='jeans', tint=(.46, .53, .66)), shoe=(.78, .76, .74)),
    'civ_f2': dict(F, lod=1, skin=(.62, .44, .34), face=dict(fface, nwid=1.15), hair=dict(style='bob', tint=(.17, .13, .115), seed=16),
                   top=dict(kind='coat', cell='g4', tint=(.62, .66, .70), grow=.014, hem=.62), sleeve=dict(cell='sleeve', tint=(.62, .66, .70), grow=.009),
                   collar=(.58, .62, .66), legs=dict(cell='slacks', tint=(.34, .34, .38)), shoe=(.30, .24, .22)),
}


def person(name, sp):
    b = Body(name, BODY)
    top, sl, lg = sp['top'], sp['sleeve'], sp['legs']
    pelvis(b, sp, lg['cell'], t(lg['tint']))
    legs(b, sp, lg['cell'], t(lg['tint']), hem=.92 if sp.get('boot') else 1.06)
    shoes(b, sp, t(sp['shoe']), sp.get('boot', False))
    k, tint = top['kind'], t(top['tint'])
    if k in ('jacket', 'cardigan', 'suit'):
        inn = sp['inner']
        panel(b, sp, inn['cell'], t(inn['tint']), -.003, 1.0 if k == 'suit' else .905, 1.528, .27, .73, n=10, m=9, dip=.024 if k == 'jacket' else .008)
        open_top(b, sp, top['cell'], tint, top['grow'], top['hem'], top['gap'], zipuv=k == 'jacket', z1=.78)
        if k != 'cardigan':
            collar(b, sp, tint, top['cell'], .10 if k != 'suit' else .13, h=.026 if k == 'jacket' else .008, fold=.040 if k == 'jacket' else .034, r=1.04 if k == 'jacket' else 1.10, z=1.518)
        if k == 'suit':
            collar(b, sp, t(inn['tint']), 'g7', .030, h=.030, fold=.022, r=.88, z=1.520)
    if k == 'closed':
        closed_top(b, sp, top['cell'], tint, top['grow'], top['hem'], puff=top.get('puff', 0))
    if k == 'coat':
        closed_top(b, sp, top['cell'], tint, top['grow'], top['hem'], hemw=.97, z1=.80)
    if 'collar' in sp:
        collar(b, sp, t(sp['collar']), 'g7', .06, h=.040 if k == 'coat' else .030, fold=.034 if k == 'coat' else .020, r=1.06 if k == 'coat' else .94)
    if 'tie' in sp:
        c = t(sp['tie'])
        wd = lambda z: float(np.interp(z, (1.10, 1.16, 1.44, 1.475, 1.500, 1.512), (.010, .034, .020, .014, .022, .020)))
        panel(b, sp, 'g7', c, .003, 1.10, 1.512, lambda z: .5 - wd(z), lambda z: .5 + wd(z), n=2, m=9, ts=(.3, .7))
    if 'apron' in sp:
        c = t(sp['apron'])
        panel(b, sp, 'g7', c, .010, .60, 1.12, .335, .665, n=8, m=7, hemw=.95, zl=.80, ts=(.02, .55))
        panel(b, sp, 'g7', mul(c, .97), .004, 1.10, 1.37, lambda z: .415 + .03 * sm(1.10, 1.37, z), lambda z: .585 - .03 * sm(1.10, 1.37, z), n=6, m=5, ts=(.55, .85))
    if 'roll' in sp:
        c = t(sp['roll'])
        b.stube([(-.050, -.066, 1.488), (-.092, -.022, 1.512), (-.090, .050, 1.528), (-.040, .098, 1.520), (.040, .098, 1.520), (.090, .050, 1.528), (.092, -.022, 1.512), (.050, -.066, 1.488)],
                [.010, .024, .030, .040, .040, .030, .024, .010], 'g7', c, seg=7)
        b.skin(lambda p: {'chest': .8, 'neck': .2})
    aa = (.70, .95) if sl['cell'] == 'g0' else (0, 1)
    sleeves(b, sp, sl['cell'], t(sl['tint']), sl['grow'], a=aa)
    hands(b, sp, t(sp['skin']))
    head(b, sp, t(sp['skin']))
    hair(b, sp)
    if 'mask' in sp:
        mask(b, sp, t(sp['mask']))
    ob = b.build(extras={'tints': {'top': t(top['tint']), 'legs': t(lg['tint']), 'skin': t(sp['skin']), 'hair': t(sp['hair']['tint']), 'shoe': t(sp['shoe'])}})
    groups = {}
    for i, w in enumerate(b.w):
        for bn, v in w.items():
            groups.setdefault(bn, []).append((i, v))
    for bn in BONES:
        if bn in groups:
            g = ob.vertex_groups.new(name=bn)
            for i, v in groups[bn]:
                g.add([i], v, 'REPLACE')
    return ob


FAR_TRIS = {1: 900, 0: 1150}


def far_copy(ob, tris):
    """A lighter copy with the same skin and weights, drawn when somebody is a long way off."""
    o2 = ob.copy()
    o2.data = ob.data.copy()
    o2.name = o2.data.name = ob.name + '_far'
    bpy.context.scene.collection.objects.link(o2)
    n = sum(len(p.vertices) - 2 for p in o2.data.polygons)
    md = o2.modifiers.new('Decimate', 'DECIMATE')
    md.ratio = min(1, tris / n)
    md.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o2
    o2.select_set(True)
    bpy.ops.object.modifier_apply(modifier='Decimate')
    return o2


def make_rig():
    arm = bpy.data.armatures.new('Rig')
    ob = bpy.data.objects.new('Rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (par, h, tl) in BONES.items():
        e = arm.edit_bones.new(n)
        e.head, e.tail = h, tl
        if par:
            e.parent = arm.edit_bones[par]
        e.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


rig = make_rig()
only = os.environ.get('ONLY')
for name, sp in CAST.items():
    if only and name not in only.split(','):
        continue
    near = person(name, sp)
    for ob in (near, far_copy(near, FAR_TRIS[1 if sp.get('lod') else 0])):
        ob.parent = rig
        md = ob.modifiers.new('Armature', 'ARMATURE')
        md.object = rig
if not os.environ.get('NOCLIPS'):
    import clips
    clips.build(rig, BONES)
export('characters', anim=True, export_animation_mode='ACTIONS', export_force_sampling=False, export_influence_nb=4, export_def_bones=False)
print('CHARACTERS_DONE')
