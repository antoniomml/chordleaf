"""Fetch selected CC BY/CC BY-SA excerpts from Song Describer without downloading 3.3 GB."""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile

BASE = "https://zenodo.org/records/10072001/files/"
TRACKS = [43881, 43886, 76658, 145371, 181803, 242384, 243734, 304771,
          304772, 305160, 305164, 309861, 345155, 347858, 357192, 357314,
          357385, 373229, 786935, 880702, 1033253, 1078392, 1243198, 1267343]


def fetch(name, limit, *args):
    return subprocess.check_output(["curl", "-fsSL", "--retry", "3", "--max-filesize",
                                    str(limit), *args, BASE + name])


def prepare(out):
    out.mkdir(exist_ok=True, parents=True)
    license_data = fetch("audio_licenses.txt", 200000)
    if hashlib.md5(license_data).hexdigest() != "cda13a080c03e14b8319430e1486ae6e":
        raise ValueError("Unexpected license file")
    licenses = {block.splitlines()[0]: block for block in license_data.decode().split("--\n") if block.strip()}
    tail = fetch("audio.zip", 80000, "-r", "-80000")
    archive = zipfile.ZipFile(io.BytesIO(tail))
    rows = []
    for track in TRACKS:
        path = f"{track%100:02d}/{track}.mp3"
        attribution = licenses[path].strip()
        if not re.search(r"creativecommons.org/licenses/by(-sa)?/", attribution):
            raise ValueError(attribution)
        entry = archive.getinfo("audio/" + path.replace(".mp3", ".2min.mp3"))
        # The central directory in the tail has offsets relative to the partial file.
        start = 3318019617 - len(tail) + entry.header_offset
        dest = out / f"{track}.mp3"
        if not dest.exists():
            size = entry.compress_size + 1024
            chunk = fetch("audio.zip", size, "-r", f"{start}-{start+size-1}")
            entry.header_offset = 0
            archive.fp = io.BytesIO(chunk)
            entry._end_offset = len(chunk)
            data = archive.read(entry)
            dest.write_bytes(data)
        data = dest.read_bytes()
        if zipfile.crc32(data) != entry.CRC:
            raise ValueError(track)
        rows.append(dict(id=track, attribution=attribution, sha256=hashlib.sha256(data).hexdigest()))
        print(track, flush=True)
    (out/"tracks.json").write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
