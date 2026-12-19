#!/bin/sh
# Offline replay. Run from repository root with the Python environment active.
set -eu
V=${1:-artifacts/vocal}
N=${2:-artifacts/neural}
cache=${3:-artifacts/compare26/cache}
scripts=experiments/audio
for mode in guitar separated demucs aam singing; do
  node "$scripts/partial-features.mjs" "$V" "$N" "$cache" "$mode"
done
python "$scripts/train-partials.py" "$V" "$cache"
python - "$V/net-0.json" <<'PY'
import json
import sys
from pathlib import Path
trained = json.loads(Path(sys.argv[1]).read_text())
app = json.loads(Path('src/browser-audio/partials.json').read_text())
if trained != app:
    raise ValueError('Refitted coefficients differ from the shipped model. Check versions and input data.')
PY
node "$scripts/replay-partials.mjs" "$V" "$N" "$cache" clean mixed separated demucs aam singing
python "$scripts/score-partials.py" "$V" "$N" "$cache" clean mixed separated demucs aam singing
for split in control holdout; do
  node "$scripts/partial-features.mjs" "$V/$split" "$N" "$cache" singing
  node "$scripts/replay-partials.mjs" "$V/$split" "$N" "$cache" singing
  python "$scripts/score-partials.py" "$V/$split" "$N" "$cache" singing --holdout
done
