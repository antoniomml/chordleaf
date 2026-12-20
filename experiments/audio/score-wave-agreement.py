"""Measure whether Wave disagreement helps prioritize review on GuitarSet caches."""
from pathlib import Path
import json
import sys
import subprocess
import tempfile

cache, fine = map(Path, sys.argv[1:3])
scripts = Path(__file__).parent
for prefix in ("", "mixed-"):
    paths = sorted(p for split in ("development", "extra", "test")
                   for p in (cache / (prefix + split)).glob("*/result.json"))
    if len(paths) != 177:
        raise ValueError("Expected 177 GuitarSet recordings")
    with tempfile.TemporaryDirectory() as work:
        for i, path in enumerate(paths, 1):
            source = fine / path.parent.relative_to(cache) / "fine.json"
            events = json.loads(source.read_text())["hybrid"]
            row = {"full": {"chords": events, "seconds": 0}}
            (Path(work) / f"{i}.json").write_text(json.dumps(row))
        sources = [p.parent for p in paths]
        print(prefix or "clean", flush=True)
        subprocess.run(["node", scripts / "compare-wave-votes.mjs", work, *sources], check=True)
        subprocess.run([sys.executable, scripts / "score-windows.py", work, *sources], check=True)
