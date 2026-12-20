"""Generate rows for a local second-listen experiment. Run from repository root."""
import json
from pathlib import Path
import subprocess
import sys

out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
rows = []
def add(group, folder, signal):
    rows.append(dict(group=group,dir=str(folder),signal=str(signal),
                     out=str(out/f"features-{len(rows)}.json")))

for mode in ("", "mixed-", "demucs-", "separated-"):
    for split in ("development", "extra", "test"):
        for path in sorted(Path("artifacts/vocal",mode+split).glob("*/fine.json")):
            signal = Path("artifacts/compare26/cache",mode+split,path.parent.name)
            add(mode+split,path.parent,signal)
for group, root in [("aam","neural/aam"),("voice","vocal/singing"),
                    ("validation","vocal/holdout/singing"),("control","vocal/control/singing")]:
    for path in sorted(Path("artifacts",root).glob("*/fine.json")):
        split = "train-" if int(path.parent.name)<=18 else "test-"
        add(split+group,path.parent,path.parent)
for folder in sys.argv[2:]:
    for path in sorted(Path(folder).glob("*/fine.json")):
        add("external",path.parent,path.parent)
manifest = out/"sources.json"
manifest.write_text(json.dumps(rows))
print(len(rows),flush=True)
subprocess.run(["node",Path(__file__).with_name("second-listen.mjs"),manifest],check=True)
