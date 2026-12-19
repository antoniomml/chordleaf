"""Paired duration scores on shared front ends, keeping AAM separate."""
from pathlib import Path
import runpy
import sys
import json
from collections import Counter
import numpy as np
tools=runpy.run_path(str(Path(__file__).with_name('compare-hybrid.py')))
def evaluate(name,paths,strict=False,trial_path=None):
    totals=Counter()
    clusters={}
    for path in paths:
        trial=json.loads((trial_path(path, strict) if trial_path else path.with_name('wave-strict.json' if strict else 'wave.json')).read_text())
        record=json.loads(path.read_text())
        truth=np.zeros(int(np.ceil(record['duration']/tools['bench']['DT'])),dtype=int)
        for e in record['events']:
            a,b=[int(np.ceil(t*22050/512)) for t in (e['time'],e['time']+e['duration'])]
            truth[a:b]=tools['code'](e['value'])
        basic=np.array([tools['simplify'](v) for v in truth])
        old,g1=tools['predict'](trial['previous'],trial['oldGuitar'],len(truth))
        new,g2=tools['predict'](trial['hybrid'],trial['guitar'],len(truth))
        solo = tools['predict'](trial['solo'],[e['label'] for e in trial['solo']],len(truth))[0] if 'solo' in trial else None
        valid=truth>0
        count=lambda v:int((v&valid).sum())
        diff=count(new==truth)-count(old==truth)
        totals.update(tracks=1,frames=count(valid),before=count(old==truth),after=count(new==truth),
                      easy1=count(g1==basic),easy2=count(g2==basic),
                      edits1=tools['measure'](truth,old)['edits'],edits2=tools['measure'](truth,new)['edits'],
                      wins=int(diff>0),losses=int(diff<0))
        if trial_path:
            # Keep all keys, tempi and players of the same progression
            # together. For AAM the independent unit is the backing track.
            key = path.parent.name
            if '_' in key:
                key = key.split('_')[1].split('-')[0]
            clusters.setdefault(key, Counter()).update(delta=diff, frames=count(valid))
        if solo is not None:
            totals['solo']+=count(solo==basic)
    metrics = ['before','after','easy1','easy2']
    if 'solo' in totals:
        metrics.append('solo')
    if clusters:
        data = np.array([[c['delta'],c['frames']] for c in clusters.values()])
        samples = np.random.default_rng(42).choice(data, size=(10000,len(data))).sum(axis=1)
        totals['interval'] = np.percentile(100*samples[:,0]/samples[:,1],[2.5,97.5]).tolist()
    print(name, totals['tracks'], *[round(100*totals[k]/totals['frames'],3) for k in metrics],
          totals['edits1'], totals['edits2'], totals['wins'], totals['losses'], flush=True)
    return dict(totals)
if __name__=='__main__':
    cache,folder=map(Path,sys.argv[1:3])
    dev='--dev' in sys.argv
    aam=sorted((folder/'aam').glob('*/result.json'))
    report={'dev':evaluate('aam-dev',aam[:6])}
    if not dev:
        if len(aam)!=36:
            raise ValueError('Expected both sets of 18 AAM songs')
        report['pilot']=evaluate('aam-pilot',aam[6:18])
        report['independent']=evaluate('aam-test',aam[18:])
    for strict in [False,True]:
        for prefix in ('','mixed-','separated-','demucs-'):
            paths=sorted(p for s in (['development'] if dev else ['development','test','extra']) for p in (cache/(prefix+s)).glob('*/result.json'))
            if len(paths)!=(24 if dev else 177):
                raise ValueError('Incomplete GuitarSet cache')
            name=('strict-' if strict else '')+(prefix or 'clean')
            report[name]=evaluate(name,paths,strict)
    (folder/('dev.json' if dev else 'scores.json')).write_text(json.dumps(report,indent=2))
