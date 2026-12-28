"""Reads the hand-made movements out of the first version's characters.glb and stores them, with the shared skeleton, in clips.pack.
Extra motion-captured movements are added by mocap.py. Run with any Python that has numpy: python tools/clips.py old/characters.glb"""
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pack import Pack
from rig import NAMES, PARENT

RATE = 30


def curve(t, v, x, mode):
    """Value of one animation track at time x: smooth, straight or stepped keys."""
    k = 3 if mode == 'CUBICSPLINE' else 1
    i = int(np.clip(np.searchsorted(t, x, 'right') - 1, 0, len(t) - 1))
    j = min(i + 1, len(t) - 1)
    a, b = v[i * k + k // 2], v[j * k + k // 2]
    d = t[j] - t[i]
    u = 0. if d <= 0 or mode == 'STEP' else float(np.clip((x - t[i]) / d, 0, 1))
    if k == 3:
        u2, u3 = u * u, u * u * u
        return (2 * u3 - 3 * u2 + 1) * a + d * (u3 - 2 * u2 + u) * v[i * 3 + 2] + (3 * u2 - 2 * u3) * b + d * (u3 - u2) * v[j * 3]
    return a * (1 - u) + (b if np.dot(a, b) >= 0 or len(a) != 4 else -b) * u


def read(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + n])
    raw = b[20 + n + 8:]
    T = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    K = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(raw, T[a['componentType']], a['count'] * K[a['type']], o).reshape(a['count'], -1).astype(float)
    return g, acc


def main(path, out):
    g, acc = read(path)
    nodes = g['nodes']
    idx = {n.get('name'): i for i, n in enumerate(nodes)}
    par = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
    old = [n for n in NAMES if n in idx and not n.startswith('tips')]
    lp = [nodes[idx[n]].get('translation', [0, 0, 0]) for n in old]
    lq = [nodes[idx[n]].get('rotation', [0, 0, 0, 1]) for n in old]
    top = nodes[par[idx['root']]]
    info = {}
    for n in nodes:
        c = n.get('extras', {}).get('clips')
        if c:
            info = json.loads(c) if isinstance(c, str) else c
    pk = Pack()
    clips = {}
    for a in g['animations']:
        name = a['name']
        dur = max(acc(s['input']).max() for s in a['samplers'])
        n = max(2, round(dur * RATE) + 1)
        q = np.repeat(np.array(lq)[None], n, 0)
        h = np.repeat(np.array(lp[old.index('hips')])[None], n, 0)
        for c in a['channels']:
            b, p = nodes[c['target']['node']].get('name'), c['target']['path']
            if b not in old or p == 'scale' or (p == 'translation' and b != 'hips'):
                continue
            s = a['samplers'][c['sampler']]
            t, v = acc(s['input'])[:, 0], acc(s['output'])
            for f in range(n):
                x = min(dur, f / (n - 1) * dur)
                y = curve(t, v, x, s.get('interpolation', 'LINEAR'))
                if p == 'rotation':
                    q[f, old.index(b)] = y / np.linalg.norm(y)
                else:
                    h[f] = y
        for f in range(1, n):                                               # neighbours on the same side of the sphere squeeze better
            s = np.sign((q[f] * q[f - 1]).sum(1, keepdims=True))
            q[f] *= np.where(s == 0, 1, s)
        pk.add('clip.%s.q' % name, np.round(q * 32767).astype(np.int16), len(old) * 4, True)
        pk.add('clip.%s.h' % name, h.astype(np.float32), 3)
        clips[name] = {'n': n, 'dur': round(float(dur), 5), 'speed': (info.get(name) or {}).get('speed', 0)}
    r = lambda v: [round(float(x), 6) for x in v]
    pk.meta = {'names': old, 'parent': [PARENT[n] or '' for n in old], 'lp': [r(v) for v in lp], 'lq': [r(v) for v in lq],
               'bq': r(top.get('rotation', [0, 0, 0, 1])), 'bp': r(top.get('translation', [0, 0, 0])), 'clips': clips}
    pk.save(out)
    print(clips)


if __name__ == '__main__':
    main(sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'clips.pack'))
