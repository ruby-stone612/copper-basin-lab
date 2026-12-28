"""The one skeleton every person in the game shares: 25 bones, the arms 45 degrees down, facing -Y (glTF +Z), metres."""
import math
import numpy as np

S2 = math.sqrt(.5)
_SH, _L1, _L2 = (.176, 0, 1.425), .29, .26
_E = _SH[0] + _L1 * S2
_W = _E + _L2 * S2
_ZE, _ZW = _SH[2] - _L1 * S2, _SH[2] - (_L1 + _L2) * S2

# name: (parent, head, tail). Tail minus head is the bone's rest direction, which is the same for everybody; heads move with the body.
BONES = {
    'root': (None, (0, 0, 0), (0, 0, .12)),
    'hips': ('root', (0, 0, .96), (0, 0, 1.06)),
    'spine': ('hips', (0, 0, 1.06), (0, 0, 1.22)),
    'chest': ('spine', (0, 0, 1.22), (0, 0, 1.48)),
    'neck': ('chest', (0, .012, 1.50), (0, .002, 1.59)),
    'head': ('neck', (0, .002, 1.59), (0, .002, 1.78)),
    'jaw': ('head', (0, -.004, 1.640), (0, -.085, 1.585)),
}
for sd, sg in (('L', 1), ('R', -1)):
    BONES.update({
        'shoulder_' + sd: ('chest', (sg * .03, .005, 1.440), (sg * .165, 0, 1.428)),
        'upperarm_' + sd: ('shoulder_' + sd, (sg * _SH[0], 0, _SH[2]), (sg * _E, .010, _ZE)),
        'forearm_' + sd: ('upperarm_' + sd, (sg * _E, .010, _ZE), (sg * _W, 0, _ZW)),
        'hand_' + sd: ('forearm_' + sd, (sg * _W, 0, _ZW), (sg * (_W + .06), 0, _ZW - .06)),
        'fingers_' + sd: ('hand_' + sd, (sg * (_W + .062), 0, _ZW - .062), (sg * (_W + .12), 0, _ZW - .12)),
        'thigh_' + sd: ('hips', (sg * .092, 0, .93), (sg * .095, -.008, .50)),
        'shin_' + sd: ('thigh_' + sd, (sg * .095, -.008, .50), (sg * .100, .012, .09)),
        'foot_' + sd: ('shin_' + sd, (sg * .100, .012, .09), (sg * .104, -.13, .02)),
    })
# finger tips, so a hand can really close round a grip
for sd, sg in (('L', 1), ('R', -1)):
    BONES['tips_' + sd] = ('fingers_' + sd, (sg * (_W + .092), 0, _ZW - .092), (sg * (_W + .14), 0, _ZW - .14))

NAMES = list(BONES)
INDEX = {n: i for i, n in enumerate(NAMES)}
PARENT = {n: BONES[n][0] for n in NAMES}
HEAD = {n: np.array(BONES[n][1], float) for n in NAMES}
DIR = {n: np.array(BONES[n][2], float) - np.array(BONES[n][1], float) for n in NAMES}
