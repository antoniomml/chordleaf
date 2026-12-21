"""Build the CC BY/BY-SA evaluation subset of Jam-ALT. Keep local."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

revision = "28302224954ef050fe752d1628dd9bac4fc8c02b"
url = f"https://huggingface.co/datasets/jamendolyrics/jam-alt/resolve/{revision}/"
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)


def fetch(name, dest):
    if not dest.exists():
        temp = dest.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "2", url + quote(name),
                        "-o", temp], check=True)
        temp.replace(dest)
    return dest


rows = []
for line in fetch("metadata.jsonl", out/"metadata.jsonl").read_text().splitlines():
    row = json.loads(line)
    if row["license_type"] not in ("CC BY", "CC BY-SA"):
        continue
    audio = fetch(row["file_name"], out/f"{len(rows)}.mp3")
    lines = [x for x in row["lines"] if x["text"].strip() and x["end"] > x["start"]]
    start = max(0, lines[0]["start"] - .3)
    chosen = [x for x in lines if x["end"] <= start + 30]
    if not chosen:
        raise ValueError(row["name"])
    rows.append(dict(id=row["name"], artist=row["artist"], genre=row["genre"],
                     language=row["language"], license=row["license_type"],
                     revision=revision, source=row["file_name"], split=row["language"],
                     audio=str(audio.resolve()), start=start, end=chosen[-1]["end"]+.3,
                     audioSha256=hashlib.sha256(audio.read_bytes()).hexdigest(),
                     reference=" ".join(x["text"] for x in chosen)))
    print(len(rows), row["language"], row["genre"], flush=True)
(out/"manifest.json").write_text(json.dumps(rows, indent=2))
