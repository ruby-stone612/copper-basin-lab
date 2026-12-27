"""The game's own data file: named number arrays plus a JSON description, shuffled and squeezed with gzip. src/pack.js reads it."""
import gzip, json, struct
import numpy as np

CODE = {np.dtype('int8'): 'i8', np.dtype('uint8'): 'u8', np.dtype('int16'): 'i16', np.dtype('uint16'): 'u16', np.dtype('uint32'): 'u32', np.dtype('float32'): 'f32'}


class Pack:
    def __init__(self):
        self.arrays, self.data, self.size, self.meta = {}, [], 0, {}

    def add(self, name, arr, comps=1, delta=False):
        """comps is how many numbers belong together; delta stores each group as the difference from the one before it."""
        a = np.ascontiguousarray(arr).reshape(-1)
        code = CODE[a.dtype]
        assert name not in self.arrays, name
        n = len(a)
        if delta and n:
            w = a.reshape(-1, comps)
            d = w.copy()
            with np.errstate(over='ignore'):
                d[1:] = w[1:] - w[:-1]
            a = d.reshape(-1)
        # numbers that belong to the same column sit together, low bytes apart from high bytes: this squeezes far better
        b = a.reshape(-1, comps).T.reshape(-1) if n else a
        raw = b.tobytes()
        k = a.dtype.itemsize
        if k > 1:
            raw = np.frombuffer(raw, np.uint8).reshape(-1, k).T.tobytes()
        self.arrays[name] = [code, comps, n, self.size, 1 if delta else 0]
        self.data.append(raw)
        self.size += len(raw)
        return name

    def save(self, path):
        head = json.dumps({'arrays': self.arrays, 'meta': self.meta}, separators=(',', ':')).encode()
        body = struct.pack('<I', len(head)) + head + b''.join(self.data)
        z = gzip.compress(body, 9, mtime=0)
        with open(path, 'wb') as f:
            f.write(z)
        print('PACK %s: %d arrays, %.2f MB, %.2f MB packed' % (path, len(self.arrays), len(body) / 1e6, len(z) / 1e6))


def quant(v, bits=16):
    """Positions as whole numbers on a grid just fine enough for the size of the thing. Returns numbers, scale, offset."""
    v = np.asarray(v, float)
    lo, hi = v.min(0), v.max(0)
    mid = (lo + hi) / 2
    s = float(max((hi - lo).max() / 2, 1e-6)) / 32767
    return np.round((v - mid) / s).astype(np.int16), s, [round(float(x), 6) for x in mid]
