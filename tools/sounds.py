# Packs the recordings of the studio into 1 file for the page.
# The folder holds 1 WAV file for each take, <name>-<number>.wav, e.g. chisel-1.wav. TAKES and BEDS say how loud each
# sound is in the studio, so a recording can be as loud as it likes. The file: the length of the list as 4 bytes,
# the list as JSON, then 1 MP3 for each take.
# Where every recording comes from, and who made it, stands in public/licences.txt.
#
# Usage:  python tools/sounds.py work/sounds [out.bin]
# Reads:  work/sounds/*.wav
# Writes: public/assets/sound.bin
# Needs:  numpy, scipy, soundfile, and the program lame, which makes the MP3 files

import json, pathlib, struct, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy import signal

RATE = 48000
# How loud the loudest tenth of a second is, in dB, when the page plays the sound at its full strength.
TAKES = {
    'chisel': -22,
    'crack': -21,
    'crack large': -15,
    'table small': -28,
    'table middle': -20,
    'table large': -13,
    'floor small': -29,
    'floor middle': -22,
    'floor large': -15,
    'block': -8,
    'brick': -24,
    'collapse': -13,
    'slide': -26,
    'sticks': -21,
    'stroke': -33,
}
# Sounds that go round: how loud they are all the way, how many seconds of the end run into the start, and whether
# they come from outside and need no echo of the room, and how finely they are stored (kbit/s).
BEDS = {
    'trickle': (-30, 0.5, 0, 128),
    'chalk': (-34, 0.25, 0, 128),
    'rub': (-34, 0.3, 0, 112),
    'room': (-58, 2, 1, 64),
    'day': (-46, 2.5, 1, 96),
    'night': (-48, 2, 1, 96),
}


def heard(x, rate):
    """The loudness of every tenth of a second, in dB, with the weights for the ear that TV stations use."""
    x = np.atleast_2d(x.T if x.ndim > 1 else x)
    b, a = signal.butter(2, 38 / (rate / 2), 'high')
    y = signal.lfilter(b, a, x)
    b, a = signal.butter(1, 1500 / (rate / 2), 'high')
    y = y + 0.58 * signal.lfilter(b, a, y)
    n = int(0.1 * rate)
    e = (y**2).mean(0)
    e = np.pad(e, (0, max(0, n - len(e))))
    return 10 * np.log10(np.convolve(e, np.ones(n) / n, 'valid') + 1e-12)


def load(path, mono):
    x, rate = sf.read(path, always_2d=True)
    x = x.mean(1, keepdims=True) if mono else x
    return signal.resample_poly(x, RATE, rate) if rate != RATE else x


def mp3(x, kbps):
    """Every sound is stored as loud as it can be, and the list holds the number that brings it back."""
    with tempfile.TemporaryDirectory() as d:
        sf.write(f'{d}/a.wav', x, RATE, subtype='PCM_24')
        subprocess.run(
            [
                'lame',
                '--quiet',
                '-q',
                '0',
                '-b',
                str(kbps),
                '-m',
                'm' if x.shape[1] == 1 else 'j',
                '--noreplaygain',
                '-t',
                f'{d}/a.wav',
                f'{d}/a.mp3',
            ],
            check=True,
        )
        return pathlib.Path(f'{d}/a.mp3').read_bytes()


def main(folder, out):
    folder = pathlib.Path(folder)
    body = bytearray()
    listing = {'takes': {}, 'beds': {}}
    rows = []

    def put(data):
        at = len(body)
        body.extend(data)
        return [at, len(data)]

    def stored(x):
        k = 10 ** (-1.5 / 20) / np.abs(x).max()
        return x * k, 1 / k

    for name, level in TAKES.items():
        files = sorted(folder.glob(f'{name.replace(" ", "-")}-[0-9]*.wav'), key=lambda p: int(p.stem.rsplit('-', 1)[1]))
        total = 0
        for f in files:
            x = load(f, True)
            l = heard(x, RATE)
            gain = 10 ** ((level - l.max()) / 20)
            y, back = stored(np.concatenate([np.zeros((int(0.03 * RATE), 1)), x, np.zeros((int(0.05 * RATE), 1))]))
            data = mp3(y, 160)
            total += len(data)
            listing['takes'].setdefault(name, []).append(
                [
                    *put(data),
                    round(gain * back, 5),
                    *([round(float(l.argmax()) / RATE, 3)] if name == 'collapse' else []),
                ]
            )
        rows.append((name, len(files), total))
    for name, (level, over, air, fine) in BEDS.items():
        f = folder / f'{name}.wav'
        if not f.exists():
            rows.append((name, 0, 0))
            continue
        x = load(f, not air)
        l = heard(x, RATE)
        gain = 10 ** ((level - 10 * np.log10((10 ** (l / 10)).mean())) / 20)
        y, back = stored(x)
        data = mp3(y, fine)
        listing['beds'][name] = [*put(data), round(gain * back, 6), over, air]
        rows.append((name, 1, len(data)))
    x = load(folder / 'answer.wav', False)
    y, _ = stored(x)
    data = mp3(y, 160)
    listing['answer'] = put(data)
    rows.append(('answer', 1, len(data)))
    head = json.dumps(listing, separators=(',', ':')).encode()
    pathlib.Path(out).write_bytes(struct.pack('<I', len(head)) + head + body)
    for n, c, b in rows:
        print(f'{n:14} {c:3} takes {b / 1024:7.0f} KB' if c else f'{n:14}  MISSING')
    print(f'{out}: {(len(head) + len(body)) / 1024:.0f} KB')


if __name__ == '__main__':
    main(
        sys.argv[1],
        sys.argv[2] if len(sys.argv) > 2 else pathlib.Path(__file__).parent.parent / 'public/assets/sound.bin',
    )
