"""Merge tools/card_data.py (types + facts) into docs/data/species.json and write docs/data/types.json."""
import json, importlib.util, os
here = os.path.dirname(__file__)
spec = importlib.util.spec_from_file_location('cd', os.path.join(here, 'card_data.py'))
cd = importlib.util.module_from_spec(spec); spec.loader.exec_module(cd)
p = os.path.join(here, '..', 'docs', 'data', 'species.json')
d = json.load(open(p))
for o in d:
    types, fact = cd.S[o['name']]
    o['types'] = types.split(',')
    o['fact'] = fact
    if o['name'] in cd.DIMORPHIC: o['dimorphic'] = True
    else: o.pop('dimorphic', None)
json.dump(d, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
json.dump({k: {'label': v[0], 'icon': v[1], 'color': v[2]} for k, v in cd.TYPES.items()},
          open(os.path.join(here, '..', 'docs', 'data', 'types.json'), 'w'), ensure_ascii=False, indent=1)
print('merged', len(d))

# BirdNET label index -> Birddex species name (only Gwinnett species), for Sound ID
lab = os.path.join(here, '..', 'docs', 'birdnet', 'labels_en_us.txt')
if os.path.exists(lab):
    names = {o['name'] for o in d}
    m = {}
    for i, line in enumerate(open(lab, encoding='utf-8').read().strip().split('\n')):
        com = line.split('_', 1)[1]
        name = cd.BIRDNET_ALIASES.get(com) or getattr(cd, 'BIRDNET_STANDINS', {}).get(com) or com
        if name in names: m[i] = name
    json.dump(m, open(os.path.join(here, '..', 'docs', 'birdnet', 'gwinnett-map.json'), 'w'), separators=(',', ':'))
    missing = names - set(m.values())
    print('birdnet map', len(m), 'labels; species not covered:', sorted(missing))
