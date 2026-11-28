import json, csv
d=json.load(open('data/species_raw.json'))
BACKYARD=set("""Mourning Dove|Eurasian Collared-Dove|Rock Pigeon|Ruby-throated Hummingbird|Rufous Hummingbird|Calliope Hummingbird|Allen's Hummingbird|Anna's Hummingbird|Chimney Swift|Common Nighthawk|Yellow-billed Cuckoo|Red-shouldered Hawk|Cooper's Hawk|Sharp-shinned Hawk|Red-tailed Hawk|Broad-winged Hawk|Black Vulture|Turkey Vulture|Barred Owl|Eastern Screech-Owl|Great Horned Owl|Red-bellied Woodpecker|Downy Woodpecker|Hairy Woodpecker|Pileated Woodpecker|Northern Flicker|Yellow-bellied Sapsucker|Red-headed Woodpecker|Eastern Phoebe|Great Crested Flycatcher|Eastern Wood-Pewee|White-eyed Vireo|Red-eyed Vireo|Blue-headed Vireo|Yellow-throated Vireo|Blue Jay|American Crow|Fish Crow|Carolina Chickadee|Tufted Titmouse|White-breasted Nuthatch|Brown-headed Nuthatch|Red-breasted Nuthatch|Brown Creeper|Blue-gray Gnatcatcher|Ruby-crowned Kinglet|Golden-crowned Kinglet|Northern House Wren|Winter Wren|Carolina Wren|European Starling|Gray Catbird|Brown Thrasher|Northern Mockingbird|Eastern Bluebird|American Robin|Hermit Thrush|Wood Thrush|Swainson's Thrush|Cedar Waxwing|House Sparrow|House Finch|Purple Finch|Pine Siskin|American Goldfinch|Evening Grosbeak|Redpoll|Chipping Sparrow|Field Sparrow|Fox Sparrow|Dark-eyed Junco|White-throated Sparrow|White-crowned Sparrow|Song Sparrow|Eastern Towhee|Red-winged Blackbird|Brown-headed Cowbird|Common Grackle|Baltimore Oriole|Orchard Oriole|Pine Warbler|Yellow-rumped Warbler|Orange-crowned Warbler|Palm Warbler|Black-and-white Warbler|Northern Parula|American Redstart|Magnolia Warbler|Chestnut-sided Warbler|Tennessee Warbler|Cape May Warbler|Black-throated Green Warbler|Black-throated Blue Warbler|Blackburnian Warbler|Bay-breasted Warbler|Blackpoll Warbler|Yellow-throated Warbler|Hooded Warbler|Common Yellowthroat|Ovenbird|Nashville Warbler|Wilson's Warbler|Northern Yellow Warbler|Summer Tanager|Scarlet Tanager|Northern Cardinal|Rose-breasted Grosbeak|Blue Grosbeak|Indigo Bunting|Painted Bunting""".split('|'))
missing=BACKYARD-{o['name'] for o in d}
assert not missing, missing
def avg(f,a,b): return sum(f[a:b])/(b-a)
def season(o):
    f=o['freq']; pk=max(f)
    win=(avg(f,0,8)+avg(f,44,48)*0+avg(f,44,48))/2 if False else (sum(f[0:8])+sum(f[44:48]))/12
    summ=avg(f,22,30)  # Jun-mid Jul
    t=0.12*pk
    if o['weeks']>=40: return 'Year-round'
    if o['rarity']=='Legendary' and o['weeks']<=4: return 'Vagrant'
    if win>=t and summ>=t: return 'Year-round'
    if win>=t: return 'Winter'
    if summ>=t: return 'Summer'
    return 'Migrant' if pk>0 else '—'
MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
order=['Common','Uncommon','Rare','Epic','Legendary']
for o in d:
    o['scope']='Backyard' if o['name'] in BACKYARD else ('Local' if o['rarity']!='Legendary' else 'County')
    o['season']=season(o)
    o['best_month']=MONTHS[o['freq'].index(max(o['freq']))//4]
json.dump(d,open('data/species.json','w'))
with open('data/gwinnett_birddex_tiers.csv','w',newline='') as fh:
    w=csv.writer(fh); w.writerow(['Bird','Rarity','Scope','Season','Best month','Peak % of checklists','Typical peak %','Weeks reported (of 48)'])
    for o in sorted(d,key=lambda o:(order.index(o['rarity']),o['name'])):
        w.writerow([o['name'],o['rarity'],o['scope'],o['season'],o['best_month'],round(o['peak']*100,1),round(o['typical_peak']*100,2),o['weeks']])
from collections import Counter
c=Counter((o['scope'],o['rarity']) for o in d)
print('scope',Counter(o['scope'] for o in d))
for s in ['Backyard','Local','County']:
    print(s,[c[(s,r)] for r in order])
print(Counter(o['season'] for o in d if o['scope']=='Backyard'))
for n in ['Eastern Screech-Owl','Baltimore Oriole','Rufous Hummingbird','Painted Bunting','Dark-eyed Junco','Ruby-throated Hummingbird','Rose-breasted Grosbeak','Pine Warbler','Red-breasted Nuthatch']:
    o=next(x for x in d if x['name']==n); print(n,o['rarity'],o['season'],o['best_month'])
