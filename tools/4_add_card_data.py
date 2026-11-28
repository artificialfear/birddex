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
json.dump(d, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
json.dump({k: {'label': v[0], 'icon': v[1], 'color': v[2]} for k, v in cd.TYPES.items()},
          open(os.path.join(here, '..', 'docs', 'data', 'types.json'), 'w'), ensure_ascii=False, indent=1)
print('merged', len(d))
