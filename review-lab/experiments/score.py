"""Recompute mechanical counts. Finding relevance in the report is a manual assessment."""
from pathlib import Path
import json
from collections import Counter
root=Path(__file__).resolve().parents[1]
def read(path):
    return json.loads(path.read_text(encoding="utf-8"))
oracle=read(root/'bench/oracle.json')
for group in ('A','B'):
    counts=Counter()
    for i in [1,2,3]:
        data=read(root/f'ratings/cases/{group}{i}.json')
        assert data.keys()==oracle.keys()
        for key,(rating,_) in data.items():
            assert rating in ('blocker','should','nit','ok')
            change=oracle[key][0]=='change'
            hold=rating in ('blocker','should')
            counts[rating]+=1
            counts[('correct_hold' if change else 'false_hold') if hold else
                   ('miss' if change else 'correct_allow')]+=1
    print('cases',group,dict(counts))
for kind,groups in [('diff','ACDR'),('follow','AD')]:
    for group in groups:
        data=[read(root/f'ratings/{kind}/{group}{i}.json') for i in [1,2,3]]
        print(kind,group,dict(Counter(d['verdict'] for d in data)), 'findings by run', [len(d['findings']) for d in data])
for file in sorted((root/'evidence').glob('requests-*.json')):
    d=read(file)
    assert d['requests']==sum(row['requests'] for row in d['flows'].values())
    assert d['matched']==sum(row['matched'] for row in d['flows'].values())
    assert d['ok']==(file.name!='requests-negative-control.json')
    print(file.name,d['matched'],'/',d['requests'],'matching,',len(d['snapshots']),'snapshots')

evidence=root/'evidence'
guard=read(evidence/'guard-results.json')
assert {x['id']: (x['exit'],x['observedMismatch']) for x in guard}=={
    'baseline':(0,None),'syntax':(0,None),'C':(0,None),
    'A':(1,'order'),'D':(1,'invoice'),'F':(1,'http')}
retries=read(evidence/'retry-results.json')
assert len(retries)==6
for x in retries:
    assert x['exit']==int(x['omittedComparison'] and x['name']!='proposed')
rounding=read(evidence/'rounding-results.json')['results']
assert len(rounding)==8
for x in rounding:
    fail=x['mode']=='half-even' and (x['cap']==50 or x['added'])
    assert x['unit']['exit']==x['http']['exit']==int(fail)
print('Verified guard controls, retry mutation and rounding mutation.')
