import json
d=json.load(open('data/species.json'))
OVR={'Eastern Screech-Owl':'Uncommon','Eastern Whip-poor-will':'Rare',"Chuck-will's-widow":'Rare'}
def group(n):
    rules=[('Redpoll','finch'),('Evening Grosbeak','finch'),('Hummingbird','hummingbird'),('Woodpecker','woodpecker'),('Sapsucker','woodpecker'),('Flicker','woodpecker'),
    ('Owl','owl'),('Screech','owl'),('Warbler','warbler'),('Parula','warbler'),('Redstart','warbler'),('Yellowthroat','warbler'),
    ('Ovenbird','warbler'),('Waterthrush','warbler'),('Chat','other'),('Sparrow','sparrow'),('Junco','sparrow'),('Towhee','sparrow'),
    ('Hawk','raptor'),('Eagle','raptor'),('Kite','raptor'),('Osprey','raptor'),('Harrier','raptor'),('Falcon','raptor'),('Kestrel','raptor'),('Merlin','raptor'),('Vulture','raptor'),
    ('Duck','waterfowl'),('Teal','waterfowl'),('Goose','waterfowl'),('Swan','waterfowl'),('Merganser','waterfowl'),('Scaup','waterfowl'),('Scoter','waterfowl'),('Wigeon','waterfowl'),('Gadwall','waterfowl'),('Mallard','waterfowl'),('Shoveler','waterfowl'),('Pintail','waterfowl'),('Canvasback','waterfowl'),('Redhead','waterfowl'),('Bufflehead','waterfowl'),('Goldeneye','waterfowl'),
    ('Heron','wader'),('Egret','wader'),('Bittern','wader'),('Ibis','wader'),('Spoonbill','wader'),('Stork','wader'),
    ('Sandpiper','shorebird'),('Plover','shorebird'),('Killdeer','shorebird'),('Yellowlegs','shorebird'),('Dunlin','shorebird'),('Snipe','shorebird'),('Woodcock','shorebird'),('Dowitcher','shorebird'),('Godwit','shorebird'),('Phalarope','shorebird'),('Stilt','shorebird'),('Avocet','shorebird'),('Willet','shorebird'),
    ('Gull','gullTern'),('Tern','gullTern'),('Thrush','thrush'),('Veery','thrush'),('Robin','thrush'),('Bluebird','thrush'),
    ('Vireo','vireo'),('Flycatcher','flycatcher'),('Phoebe','flycatcher'),('Pewee','flycatcher'),('Kingbird','flycatcher'),
    ('Swallow','swallow'),('Martin','swallow'),('Finch','finch'),('Goldfinch','finch'),('Siskin','finch'),('Grosbeak','cardinal'),('Cardinal','cardinal'),('Bunting','cardinal'),('Tanager','cardinal'),('Dickcissel','cardinal'),
    ('Oriole','blackbird'),('Blackbird','blackbird'),('Grackle','blackbird'),('Cowbird','blackbird'),('Meadowlark','blackbird'),('Bobolink','blackbird'),
    ('Wren','wren'),('Nuthatch','nuthatch'),('Kinglet','kinglet'),('Dove','dove'),('Pigeon','dove')]
    for k,g in rules:
        if k in n: return g
    return 'other'
out=[]
for i,o in enumerate(d,1):
    r=OVR.get(o['name'],o['rarity'])
    out.append({'n':i,'name':o['name'],'rarity':r,'scope':o['scope'],'season':o['season'],'best':o['best_month'],
                'group':group(o['name']),'w':[round(x,4) for x in o['freq']]})
json.dump(out,open('docs/data/species.json','w'),separators=(',',':'))
from collections import Counter
print(len(out),Counter(o['group'] for o in out if o['scope']=='Backyard'))
print([o['name'] for o in out if o['group']=='other'])
