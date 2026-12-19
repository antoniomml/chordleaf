"""Fit chord type only, on clean GuitarSet recordings. Never reads user songs."""
import argparse
import json
from pathlib import Path
import runpy

bench = runpy.run_path(str(Path(__file__).with_name('compare-harmony.py')))


def export_model(cases, group, file):
    model = bench["fit"](cases, group, False)
    names = [bench["QUALITIES"][bench["QUALITY"].index(c)] for c in model.classes_]
    rows = {name: [round(float(n), 6) for n in [bias, *row]]
            for name, bias, row in zip(names, model.intercept_, model.coef_)}
    file.write_text(json.dumps(rows, indent=2)+'\n')


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    paths = sorted(p for split in ('test', 'development', 'extra')
                   for p in (args.cache/split).glob('*/result.json'))
    if len(paths) != 177:
        parser.error("Expected 177 uncorrected clean recordings")
    cases = [bench['read_case'](p, None) for p in paths]
    for group in [1, 2, 3, 0]:
        export_model(cases, group, args.cache/f"quality-{group}.json")
