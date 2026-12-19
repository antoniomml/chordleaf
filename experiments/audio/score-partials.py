"""Use the exact Wave scoring policy and references for paired evaluation."""
import json
from pathlib import Path
import runpy
import sys

evaluate=runpy.run_path(str(Path(__file__).with_name('score-wave.py')))['evaluate']
v,n,cache=map(Path,sys.argv[1:4])
dev='--dev' in sys.argv
report={}
def trial(path,strict):
    source=n if path.parent.parent.name=='aam' else v
    return source/path.parent.parent.name/path.parent.name/('fine-strict.json' if strict else 'fine.json')

for mode in sys.argv[4:]:
    if mode.startswith('--'):
        continue
    if mode in ('aam','singing'):
        paths=sorted(((n if mode=='aam' else v)/mode).glob('*/result.json'))
        if '--holdout' in sys.argv:
            if [p.parent.name for p in paths]!=[f'{i:04d}' for i in range(37,51)]:
                raise ValueError('Missing fresh validation song')
            report[mode]=evaluate(mode,paths,False,trial)
            continue
        if len(paths)!=36:
            raise ValueError('Missing AAM songs')
        report[mode]=evaluate(mode,paths[:18] if dev else paths[18:],False,trial)
    else:
        prefix='' if mode=='clean' else mode+'-'
        paths=sorted(p for s in (['development'] if dev else ['development','test','extra'])
                     for p in (cache/(prefix+s)).glob('*/result.json'))
        if len(paths)!=(24 if dev else 177):
            raise ValueError('Missing guitar recordings')
        for strict in (False,True):
            name=('strict-' if strict else '')+mode
            report[name]=evaluate(name,paths,strict,trial)
(v/('dev.json' if dev else 'scores.json')).write_text(json.dumps(report,indent=2))
