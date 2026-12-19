"""Read the pinned CC0 McGill Billboard 2.0 features and 2.0.1 annotations locally."""
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import tarfile
import unicodedata

import numpy as np

FILES = {
    'billboard-2.0-index.csv': 'fc39435098814f1a4f1dd5c95c72aff399b648b78f33a59682924dfb9b5280fb',
    'billboard-2.0.1-lab.tar.xz': '718f870cbe37134c3f3a52add7c46058ad313f1a568518438887fcd2dcf27d01',
    'billboard-2.0-chordino.tar.xz': 'ad115a9a6bdc88e6dad73512e434461d78c6531638a59e6fded7ee7268b59ca6',
}


def clean(name):
    name = unicodedata.normalize("NFKD", name.casefold()).encode("ascii","ignore").decode()
    return re.sub("[^a-z0-9]", "", re.sub(r"^the ", "", name.strip()).replace("&", "and"))


def prepare(root):
    for name, digest in FILES.items():
        with (root/name).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError(f"Checksum mismatch: {name}")
    out = root/"tracks"
    out.mkdir(exist_ok=True)
    with (root/'billboard-2.0-index.csv').open() as meta:
        rows = {int(r['id']): r for r in csv.DictReader(meta) if r['artist']}
    with tarfile.open(root/'billboard-2.0.1-lab.tar.xz', 'r|xz') as archive:
        for member in archive:
            if member.name.endswith('/full.lab'):
                idx = int(Path(member.name).parent.name)
                rows[idx]['labels'] = archive.extractfile(member).read().decode().splitlines()
    with tarfile.open(root/'billboard-2.0-chordino.tar.xz', 'r|xz') as archive:
        for member in archive:
            if not member.name.endswith('/bothchroma.csv'):
                continue
            idx = int(Path(member.name).parent.name)
            data = archive.extractfile(member).read()
            rows[idx]['digest'] = hashlib.sha256(data).hexdigest()
            target = out/f'{idx}.npy'
            values = np.loadtxt(io.BytesIO(data), dtype='f', delimiter=',', usecols=range(1,26))
            if not np.all(np.isfinite(values)) or np.any(np.diff(values[:,0])<=0):
                raise ValueError(idx)
            # Chordino emits bass and treble in A..G# order. Our browser
            # only provides one chroma, so use treble alone in C..B order.
            treble = np.roll(values[:,13:], -3, axis=1)
            np.save(target, np.c_[values[:,0],treble])
            if idx%100==0:print(idx,flush=True)
    seen = set()
    tracks=[]
    for idx, row in sorted(rows.items()):
        title, artist = clean(row['title']), clean(row['artist'])
        keys = {('id',row['digest']),('song',title,artist)}
        if not seen.intersection(keys):
            tracks.append(row)
        seen.update(keys)
    (root/'tracks.json').write_text(json.dumps(tracks))
    print(len(rows),len(tracks),len({clean(r['artist']) for r in tracks}))


if __name__ == '__main__':
    prepare(Path(sys.argv[1]))
