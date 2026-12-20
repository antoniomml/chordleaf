"""Cross-check exported browser weights on the reserved Billboard inputs."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

import numpy as np
from threadpoolctl import threadpool_limits
import torch

tools = runpy.run_path(str(Path(__file__).with_name("train-progressions.py")))
bb = tools["bb"]
data, out = map(Path, sys.argv[1:])
rows = json.loads((data / "tracks.json").read_text())
bb["partition"](rows)
model = tools["Progressions"]()
model.load_state_dict(torch.load(out / "progressions.pt", weights_only=True))
model.eval()
with torch.no_grad(), threadpool_limits(limits=1), tempfile.TemporaryDirectory() as temp:
    path = Path(temp)/"inputs.bin"
    with path.open("wb") as stream:
        for r in rows:
            if r["split"] != "test":
                continue
            x, _ = bb["examples"](data, r)
            logits = model(*tools["encode"](x))
            np.array([len(x)],"f").tofile(stream)
            x[0,12:].astype("f").tofile(stream)
            x[:,:12].astype("f").tofile(stream)
            logits.numpy().tofile(stream)
    subprocess.run(["node", Path(__file__).with_suffix(".mjs"), path], check=True)
