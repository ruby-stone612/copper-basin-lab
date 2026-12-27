# Makes every spoken line of the story with Kokoro (Apache-2.0), an open text-to-speech model that runs on the processor.
#   python gen.py            -> out/*.npy, voices.json (place, time and mouth movement per line), voices.pack (all the mp3 files in one)
import json, os, re, subprocess, sys, time, hashlib, numpy as np
from kokoro_onnx import Kokoro
SR = 24000
CAST = {   # who: voices and weights, speed, pitch, loudness, phone
  'cal':     ({'af_heart': .8, 'af_sarah': .2}, .95, .965, 0, False),   # Lucia: warm and low, younger than Mags
  'mags':    ({'af_bella': .45, 'af_kore': .55}, .92, .935, 0, False),
  'vin':     ({'am_fenrir': .55, 'bm_george': .45}, .94, .93, 0, False),
  'vinp':    ({'am_fenrir': .55, 'bm_george': .45}, .94, .93, 0, True),
  'rourke':  ({'bf_emma': 1}, .96, .985, 0, False),
  'rourkep': ({'bf_emma': 1}, .96, .985, 0, True),
  'rourkec': ({'bf_emma': 1}, .96, .985, 0, True),
  'eli':     ({'am_puck': 1}, 1.0, 1.02, 0, True),
  'dez':     ({'am_echo': 1}, .9, 1.0, 0, False),
  'tolly':   ({'am_eric': .6, 'am_fenrir': .4}, 1.08, 1.02, 2, False),
  'thug':    ({'am_liam': 1}, 1.08, .97, 2, False),
  'pawn':    ({'am_santa': 1}, .97, 1.0, 0, False),
}
SAY = [(r'\bReyne\b', 'Rain'), (r'\bTunde', 'Toonday'), (r'\bRourke\b', 'Rork'), (r'^\.\.\.', ''), (r'\.\.\.\s*(?=[A-Z])', '. '), (r'\. \.', '.'), (r"(^|\s)'(?=[A-Z])", r'\1'), (r"([.!?])'(?=\s|$)", r'\1')]
SPEED = {'Again. And breathe this time.': .9, 'So count.': .85, 'One.': .85, 'Two.': .85, 'No. No, no, no. Come on!': 1.15, 'Lucia? Lucia, wait!': 1.12, 'I paid for the flowers!': 1.05, "Dez. Dez, I didn't...": .9, 'Oh, Lucia.': .85, 'Open the door! I pay you! I pay all of you!': 1.12, 'Mags. It\'s me. They\'re gone.': .9, '...I know, kid. Your other right.': .9}
NAME = ('lˈuːʃə', 'luːsˈiːə')   # her name is said loo-SEE-a
def ff(args, data=None): return subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', *args], input=data, stdout=subprocess.PIPE, check=True).stdout
def trim(a, thr=.006, keep=.03):
    i = np.where(np.abs(a) > thr)[0]; k = int(keep * SR); return a[max(0, i[0] - k): i[-1] + k * 3] if len(i) else a
def main():
    L = json.load(open('lines.json')); os.makedirs('out', exist_ok=True); k = Kokoro('kokoro.onnx', 'voices.bin'); T0 = time.time(); index = {}; pack = b''; total = 0; allw = []
    for n, l in enumerate(L):
        who, text = l['who'], l['text']; mix, sp, pitch, db, phone = CAST[who]; said = text
        for a, b in SAY: said = re.sub(a, b, said)
        said = said.strip(); sp *= SPEED.get(text, 1); key = hashlib.md5((who + said + repr(CAST[who]) + str(sp)).encode()).hexdigest()[:10]; raw = 'out/' + key + '.npy'
        if os.path.exists(raw): a = np.load(raw)
        else:
            style = sum(k.get_voice_style(v) * w for v, w in mix.items()).astype(np.float32); lang = 'en-gb' if 'bf_emma' in mix else 'en-us'; ph = k.tokenizer.phonemize(said, lang).replace(*NAME); a, sr = k.create(ph, voice=style, speed=sp / pitch if pitch < 1 else sp, lang=lang, is_phonemes=True); a = trim(np.asarray(a, np.float32)); np.save(raw, a)
        f = []
        if pitch != 1: f += ['asetrate=%d' % round(SR * pitch), 'aresample=%d' % SR]
        f += ['highpass=f=85', 'acompressor=threshold=-24dB:ratio=2.6:attack=6:release=140']
        if phone: f += ['highpass=f=380', 'highpass=f=380', 'lowpass=f=3300', 'lowpass=f=3300', 'equalizer=f=1700:t=q:w=1.1:g=5']
        else: f += ['equalizer=f=230:t=q:w=1:g=1.5', 'equalizer=f=3200:t=q:w=1.2:g=2']
        b = np.frombuffer(ff(['-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', ','.join(f), '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'], a.astype('<f4').tobytes()), '<f4').copy()
        if phone: b = np.tanh(b * 3.2 / max(1e-3, np.abs(b).max())) * .5
        w = int(.02 * SR); m = len(b) // w; e = np.sqrt((b[:m * w].reshape(m, w) ** 2).mean(1)); loud = np.sqrt((e[e > e.max() * .18] ** 2).mean()); b = b * (10 ** ((-19.5 + db) / 20) / loud); b = np.where(np.abs(b) > .62, np.sign(b) * (.62 + .33 * np.tanh((np.abs(b) - .62) / .33)), b)
        r = int(.008 * SR); b[:r] *= np.linspace(0, 1, r); r = int(.04 * SR); b[-r:] *= np.linspace(1, 0, r); d = len(b) / SR; total += d
        w = SR // 30; m = len(b) // w; e = np.sqrt((b[:m * w].reshape(m, w) ** 2).mean(1)); e = np.clip((e / np.percentile(e, 93) - .06) / .94, 0, 1) ** .75; env = ''.join(str(int(round(v * 9))) for v in e)
        mp3 = ff(['-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', '-f', 'mp3', '-'], b.astype('<f4').tobytes()); index[who + '|' + text] = [len(pack), len(mp3), round(d, 2), env]; pack += mp3; allw += [b, np.zeros(int(.7 * SR), np.float32)]
        print(n, who, round(d, 2), 's', round(len(text) / d), 'ch/s |', said, flush=True)
    json.dump(index, open('voices.json', 'w'), separators=(',', ':'), ensure_ascii=False); open('voices.pack', 'wb').write(pack); a = np.concatenate(allw); ff(['-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '64k', 'all.mp3'], a.astype('<f4').tobytes()); print('lines', len(L), 'seconds', round(total), 'pack', len(pack), 'took', round(time.time() - T0))
main()
