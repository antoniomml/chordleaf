"""Compare the portable JS classifier and both CPU checkpoints on held-out inputs."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

import numpy as np
from threadpoolctl import threadpool_limits
import torch

tools=runpy.run_path(str(Path(__file__).with_name("train-complex.py")))
out=Path(sys.argv[1])
with tempfile.TemporaryDirectory() as temp, threadpool_limits(limits=1):
    torch.set_num_threads(1)
    x,_,_=tools["prepare"](out,"test",json.loads((out/"bank.json").read_text()))
    inp=Path(temp)/"inputs.bin"
    x.numpy().tofile(inp)
    for folder in (out,out/"balanced"):
        net=tools["Complex"]()
        net.load_state_dict(torch.load(folder/"complex.pt",weights_only=True))
        expected=tools["predictions"](net,x)
        dest=Path(temp)/"expected.bin"
        expected.numpy().astype("<i4").tofile(dest)
        subprocess.run(["node",Path(__file__).with_suffix(".mjs"),folder/"complex.json",inp,dest],check=True)
