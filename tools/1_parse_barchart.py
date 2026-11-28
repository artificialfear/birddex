import csv, re, json, sys
lines = open(sys.argv[1], encoding='utf-8').read().splitlines()
samples=None; rows=[]
for ln in lines:
    p=ln.split('\t')
    if p[0].startswith('Sample Size'):
        samples=[float(x) for x in p[1:] if x.strip()]
    elif samples and len(p)>40 and p[0].strip():
        rows.append((p[0].strip(), [float(x) for x in p[1:49]]))
EXCLUDE_ESCAPES={'Swan Goose','Egyptian Goose','Red Junglefowl','Pin-tailed Whydah','Muscovy Duck','Monk Parakeet','Nanday Parakeet'}
def is_species(n):
    return not (' sp.' in n or n.endswith('sp.') or '/' in n or '(hybrid)' in n or ' x ' in n or 'Domestic' in n or n.startswith('new world') or n.startswith('passerine') or n.startswith('diurnal'))
out=[]
for name,f in rows:
    if not is_species(name) or name in EXCLUDE_ESCAPES: continue
    s=sorted(f,reverse=True); third=s[2]
    weeks=sum(1 for x in f if x>0)
    annual=sum(a*b for a,b in zip(f,samples))/sum(samples)
    out.append(dict(name=name,peak=s[0],typical_peak=third,weeks=weeks,annual=annual,freq=f))
# typical peak = 3rd-best week: robust to one-off chases
def tier(t):
    if t>=0.20: return 'Common'
    if t>=0.05: return 'Uncommon'
    if t>=0.01: return 'Rare'
    if t>=0.002: return 'Epic'
    return 'Legendary'
for o in out: o['rarity']=tier(o['typical_peak'])
json.dump(out,open('data/species_raw.json','w'))
from collections import Counter
print(len(rows),'rows',len(out),'species'); print(Counter(o['rarity'] for o in out))
for r in ['Common','Uncommon','Rare','Epic','Legendary']:
    names=[o['name'] for o in out if o['rarity']==r]
    print('\n==',r,len(names)); print('; '.join(names))
