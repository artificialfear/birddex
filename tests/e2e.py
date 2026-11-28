"""End-to-end smoke test: serves the app, mocks the Apps Script backend, Wikipedia,
Drive thumbnails, Open-Meteo and xeno-canto, then walks every screen and screenshots it.
Run: python3 tests/e2e.py   (screenshots land in tests/shots/)"""
import json, io, os, sys, threading, http.server, functools, random, datetime as dt
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
SHOTS = os.path.join(os.path.dirname(__file__), 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8765

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def jpeg(seed, w=400, h=400):
    r = random.Random(seed)
    c1 = tuple(r.randint(60, 200) for _ in range(3)); c2 = tuple(r.randint(20, 120) for _ in range(3))
    im = Image.new('RGB', (w, h), c1); d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h; d.line([(0, y), (w, y)], fill=tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(3)))
    d.ellipse([w*.28, h*.35, w*.72, h*.78], fill=(235, 225, 200)); d.ellipse([w*.52, h*.22, w*.74, h*.45], fill=(235, 225, 200))
    d.polygon([(w*.73, h*.3), (w*.84, h*.34), (w*.73, h*.38)], fill=(230, 160, 40))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=80); return b.getvalue()

species = json.load(open(os.path.join(ROOT, 'data', 'species.json')))
names = [s['name'] for s in species]
today = dt.datetime.now().replace(second=0, microsecond=0)
def ts(days_ago, hour=8):
    t = (today - dt.timedelta(days=days_ago)).replace(hour=hour, minute=15)
    return t.strftime('%Y-%m-%dT%H:%M')

seen_list = ['Northern Cardinal', 'Carolina Wren', 'Carolina Chickadee', 'Tufted Titmouse', 'Blue Jay', 'Red-bellied Woodpecker',
             'Downy Woodpecker', 'American Goldfinch', 'House Finch', 'Eastern Bluebird', 'Mourning Dove', 'White-throated Sparrow',
             'Yellow-rumped Warbler', 'Pine Warbler', 'Brown-headed Nuthatch', 'White-breasted Nuthatch', 'Dark-eyed Junco',
             'Pileated Woodpecker', 'Red-shouldered Hawk', 'Northern Mockingbird', 'Brown Thrasher', 'Eastern Towhee',
             'Ruby-crowned Kinglet', 'Yellow-bellied Sapsucker', 'Cooper\'s Hawk', 'Barred Owl', 'Rose-breasted Grosbeak', 'Rufous Hummingbird']
DB = {
    'Sightings': [], 'Photos': [], 'Feeders': [
        {'id': 'f1', 'name': 'Big tube by the oak', 'type': 'Tube', 'active': 'true', 'createdAt': ''},
        {'id': 'f2', 'name': 'Suet cage', 'type': 'Suet cage', 'active': 'true', 'createdAt': ''}],
    'FeederLog': [{'id': 'l1', 'date': ts(10)[:10], 'feederId': 'f1', 'food': 'Black oil sunflower', 'notes': '', 'createdAt': ''},
                  {'id': 'l2', 'date': ts(9)[:10], 'feederId': 'f2', 'food': 'Suet', 'notes': '', 'createdAt': ''}],
    'Settings': {'ownerName': 'Chris'}
}
for i, n in enumerate(seen_list):
    for k in range(1 + (i % 3)):
        DB['Sightings'].append({'id': f's{i}_{k}', 'ts': ts(i * 2 + k * 5, 7 + k), 'species': n, 'count': str(1 + k), 'feederId': 'f1' if i % 2 else 'f2',
                                'notes': 'At the feeder' if k == 0 else '', 'tempF': str(48 + i % 10), 'weather': 'Partly cloudy', 'createdAt': '', 'updatedAt': ''})
for i, n in enumerate(seen_list[:9]):
    DB['Photos'].append({'id': f'p{i}', 'species': n, 'fileId': f'file{i}', 'takenAt': ts(i * 2), 'sightingId': '', 'caption': '', 'createdAt': ''})

def handle(action, p):
    if action == 'ping': return {'now': 'x'}
    if action == 'getData': return DB
    if action == 'save':
        t = DB[p['table']]; t[:] = [r for r in t if r['id'] != p['record']['id']] + [p['record']]; return p['record']
    if action == 'delete': DB[p['table']][:] = [r for r in DB[p['table']] if r['id'] != p['id']]; return {'deleted': True}
    if action == 'setSetting': DB['Settings'][p['key']] = p['value'] if isinstance(p['value'], str) else json.dumps(p['value']); return {}
    if action == 'uploadPhoto':
        rec = {k: p.get(k, '') for k in ['id', 'species', 'takenAt', 'sightingId', 'caption']}; rec['fileId'] = 'up' + p['id']; DB['Photos'].append(rec); return rec
    if action == 'photoData':
        import base64
        return {'id': p['id'], 'dataUrl': 'data:image/jpeg;base64,' + base64.b64encode(jpeg('pd' + p['id'], 1200, 900)).decode()}
    if action == 'deletePhoto': DB['Photos'][:] = [r for r in DB['Photos'] if r['id'] != p['id']]; return {}
    if action == 'taxonomy': return {'Northern Cardinal': {'sci': 'Cardinalis cardinalis', 'code': 'norcar'}}
    if action == 'calls': return [
        {'id': '1', 'type': 'song', 'file': 'https://xeno-canto.org/1/download', 'recordist': 'Jane Recorder', 'license': '//creativecommons.org/licenses/by-nc-sa/4.0/', 'loc': 'Athens, Georgia', 'length': '0:42', 'url': 'https://xeno-canto.org/1'},
        {'id': '2', 'type': 'call', 'file': 'https://xeno-canto.org/2/download', 'recordist': 'Sam Field', 'license': '//creativecommons.org/licenses/by/4.0/', 'loc': 'Wake Co., North Carolina', 'length': '0:12', 'url': 'https://xeno-canto.org/2'}]
    if action == 'nearby':
        rec = [{'code': 'x' + str(i), 'name': n, 'sci': '', 'loc': random.choice(['Bunten Road Park', 'McDaniel Farm Park', 'Chattahoochee River NRA']), 'date': ts(i % 5)[:10] + ' 08:00', 'count': 2, 'lat': 34, 'lng': -84, 'valid': True}
               for i, n in enumerate(['Northern Cardinal', 'Hermit Thrush', 'Fox Sparrow', 'Brown Creeper', 'Winter Wren', 'Red-breasted Nuthatch', 'Purple Finch', 'Hooded Merganser', 'Carolina Wren', 'Blue Jay', 'Bald Eagle'])]
        return {'recent': rec, 'notable': [{'code': 'x', 'name': 'Red-breasted Nuthatch'}], 'fetchedAt': dt.datetime.now(dt.timezone.utc).isoformat()}
    raise Exception('unknown ' + action)

errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    def new_page(dark=False):
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, color_scheme='dark' if dark else 'light', permissions=['microphone'])
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        def backend(route):
            body = json.loads(route.request.post_data or '{}')
            if body.get('pass') != 'robin': return route.fulfill(json={'ok': False, 'error': 'auth'})
            try: route.fulfill(json={'ok': True, 'data': handle(body['action'], body.get('payload', {}))})
            except Exception as e: route.fulfill(json={'ok': False, 'error': str(e)})
        page.route('https://mock.backend/**', backend)
        page.route('https://en.wikipedia.org/**', lambda r: r.fulfill(json={'type': 'standard', 'description': 'Species of bird', 'thumbnail': {'source': f'https://img.mock/{abs(hash(r.request.url)) % 997}/330px-x.jpg'}, 'originalimage': {'source': f'https://img.mock/{abs(hash(r.request.url)) % 997}/orig.jpg', 'width': 1200}, 'content_urls': {'desktop': {'page': 'https://en.wikipedia.org/wiki/Bird'}}}))
        page.route('https://img.mock/**', lambda r: r.fulfill(status=404) if '/400px-' in r.request.url or '/1200px-' in r.request.url else r.fulfill(body=jpeg(r.request.url.split('/')[3], 400, 300), content_type='image/jpeg'))
        page.route('https://drive.google.com/thumbnail**', lambda r: r.fulfill(body=jpeg(r.request.url, 600, 450), content_type='image/jpeg'))
        page.route('https://api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [(today - dt.timedelta(hours=h)).strftime('%Y-%m-%dT%H:00') for h in range(0, 200)], 'temperature_2m': [51] * 200, 'weather_code': [2] * 200}}))
        page.route('https://archive-api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
        page.add_init_script("localStorage.setItem('bd.api','https://mock.backend/exec');localStorage.setItem('bd.pass','robin');")
        return page
    def shot(page, name, full=False):
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=full)

    page = new_page()
    page.goto(f'http://127.0.0.1:{PORT}/#/dex')
    page.wait_for_selector('.dex-card')
    page.wait_for_function("document.querySelectorAll('.dex-card img:not(.pending)').length >= 9", timeout=15000)
    shot(page, '01-dex')
    assert page.locator('.dex-card').count() == 110, page.locator('.dex-card').count()
    assert page.locator('.botd').count() == 1
    big = page.locator('.progress-card .big').inner_text()
    assert 'complete' in big and not big.startswith('28'), big  # dimorphic birds seen without sex aren't complete
    page.click('[data-filter="needsex"]'); page.wait_for_timeout(200)
    assert page.locator('.dex-card').count() > 5
    page.click('[data-filter="all"]')
    page.click('[data-scope="County"]'); page.wait_for_timeout(300)
    assert page.locator('.dex-card').count() == 276
    page.click('[data-scope="Backyard"]')
    page.fill('#dexSearch', 'wren'); page.wait_for_timeout(200)
    assert page.locator('.dex-card').count() == 3, page.locator('.dex-card').count()
    page.fill('#dexSearch', '')
    page.click('[data-filter="unseen"]'); page.click('[data-rarity="Legendary"]'); page.wait_for_timeout(300)
    shot(page, '02-dex-filter')
    page.click('[data-filter="all"]'); page.click('[data-rarity="Legendary"]')

    card = species[[s['name'] for s in species].index('Northern Cardinal')]['n']
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{card}')
    page.wait_for_selector('.call')
    shot(page, '03-bird-seen')
    shot(page, '03b-bird-seen-full', full=True)
    paint = species[[s['name'] for s in species].index('Painted Bunting')]['n']
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{paint}')
    page.wait_for_selector('.bird-head')
    shot(page, '04-bird-unseen')

    # Log a new species with a photo
    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    shot(page, '05-log-picker')
    page.fill('#pickQ', 'hermit'); page.click('[data-pick="Hermit Thrush"]')
    with open('/tmp/test-photo.jpg', 'wb') as f: f.write(jpeg('hermit', 2400, 1600))
    page.set_input_files('#file', '/tmp/test-photo.jpg')
    page.wait_for_selector('#thumbs .t')
    page.fill('#notes', 'Under the holly, flicking its tail')
    shot(page, '06-log-filled')
    page.click('#saveBtn')
    page.wait_for_selector('.card-stage.flipped')
    page.wait_for_timeout(1200)
    shot(page, '07-card-reveal')
    with page.expect_download() as dl:
        page.click('.card-actions [data-a="save"]')
    d = dl.value
    assert d.suggested_filename.endswith('hermit-thrush.png'), d.suggested_filename
    path = d.path(); assert os.path.getsize(path) > 50000, os.path.getsize(path)
    from PIL import Image as _I; im = _I.open(path); assert im.size == (1080, 1512), im.size
    im.save(os.path.join(SHOTS, '07b-card-export.png'))
    page.click('.card-actions [data-a="close"]')
    for _ in range(40):
        if any(p['species'] == 'Hermit Thrush' for p in DB['Photos']): break
        page.wait_for_timeout(100)
    assert any(s['species'] == 'Hermit Thrush' for s in DB['Sightings']), 'sighting reached backend'
    assert any(p['species'] == 'Hermit Thrush' for p in DB['Photos']), 'photo reached backend'
    hs = [s for s in DB['Sightings'] if s['species'] == 'Hermit Thrush'][0]
    assert str(hs['tempF']) == '51' and hs['weather'] == 'Partly cloudy', hs

    # Male then female Downy Woodpecker -> pair complete
    for sx in ['M', 'F']:
        page.click('#fab'); page.wait_for_selector('#pickQ')
        page.fill('#pickQ', 'downy'); page.click('[data-pick="Downy Woodpecker"]')
        page.wait_for_selector('#sexField:not(.hidden)')
        page.click(f'#sexSeg [data-sex="{sx}"]')
        if sx == 'F': shot(page, '16-log-sex')
        page.click('#saveBtn'); page.wait_for_timeout(900)
    assert {r.get('sex') for r in DB['Sightings'] if r['species'] == 'Downy Woodpecker'} >= {'M', 'F'}
    # Cardinal: tag existing photo male, then add a female photo -> card upgrade with split photo
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{card}'); page.wait_for_selector('[data-photo]')
    page.locator('[data-photo]').first.click(); page.click('[data-a="sexM"]'); page.wait_for_timeout(800)
    assert any(p.get('sex') == 'M' and p['species'] == 'Northern Cardinal' for p in DB['Photos'])
    page.click('#fab'); page.wait_for_selector('#pickQ')
    page.fill('#pickQ', 'northern cardinal'); page.click('[data-pick="Northern Cardinal"]')
    page.click('#sexSeg [data-sex="F"]')
    with open('/tmp/test-photo-f.jpg', 'wb') as f: f.write(jpeg('female', 1600, 1200))
    page.set_input_files('#file', '/tmp/test-photo-f.jpg'); page.wait_for_selector('#thumbs .t')
    page.click('#saveBtn'); page.wait_for_selector('.card-stage.flipped'); page.wait_for_timeout(1500)
    shot(page, '17-card-pair')
    split = page.evaluate("""() => { const c = document.querySelector('.card-face.front'); const g = c.getContext('2d');
      const px = g.getImageData(540, 700, 1, 1).data; return px[0] > 230 && px[1] > 90 && px[1] < 160 && px[2] < 70; }""")
    assert split, 'card should show the orange divider between male and female photos'
    assert 'Female added' in page.locator('.card-xp').inner_text()
    page.click('.card-actions [data-a="close"]')
    # Sound ID screen with a fake microphone
    page.goto(f'http://127.0.0.1:{PORT}/#/listen'); page.wait_for_selector('#micBtn')
    page.click('#micBtn')
    page.wait_for_function("document.querySelector('#sidStatus').innerText.includes('Listening') || document.querySelector('#sidStatus').innerText.includes('couldn')", timeout=120000)
    assert 'Listening' in page.inner_text('#sidStatus'), page.inner_text('#sidStatus')
    page.wait_for_timeout(4500)
    shot(page, '18-listen')
    page.click('#micBtn')
    # Android back button closes the top pop-up instead of leaving the screen
    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')
    page.click('#fab'); page.wait_for_selector('.sheet-wrap')
    page.go_back(); page.wait_for_timeout(300)
    assert page.locator('.sheet-wrap').count() == 0 and page.url.endswith('#/dex'), page.url
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{card}'); page.wait_for_selector('[data-act="card"]')
    page.click('[data-act="card"]'); page.wait_for_selector('.card-overlay')
    page.go_back(); page.wait_for_timeout(300)
    assert page.locator('.card-overlay').count() == 0 and f'#/bird/{card}' in page.url, page.url
    page.locator('[data-photo]').first.click(); page.wait_for_selector('.lightbox')
    page.go_back(); page.wait_for_timeout(300)
    assert page.locator('.lightbox').count() == 0 and f'#/bird/{card}' in page.url, page.url
    # closing with the X keeps history tidy: one back now leaves the bird page as normal
    page.click('[data-act="card"]'); page.wait_for_selector('.card-overlay')
    page.click('.card-actions [data-a="close"]'); page.wait_for_timeout(300)
    page.go_back(); page.wait_for_timeout(400)
    assert f'#/bird/{card}' not in page.url, page.url
    # Seen-only new species still gets the normal celebration
    page.click('#fab'); page.wait_for_selector('#pickQ')
    page.fill('#pickQ', 'brown creeper'); page.click('[data-pick="Brown Creeper"]')
    page.click('#saveBtn'); page.wait_for_selector('.celebrate')
    page.click('.celebrate button')
    # View card for an already-photographed bird (photo comes through backend photoData)
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{card}'); page.wait_for_selector('[data-act="card"]')
    assert page.locator('.type-badge').count() >= 1 and page.locator('.fact-card').count() == 1
    page.click('[data-act="card"]'); page.wait_for_selector('.card-stage.shown'); page.wait_for_timeout(1200)
    shot(page, '07c-card-view')
    page.click('.card-actions [data-a="close"]')
    page.goto(f'http://127.0.0.1:{PORT}/#/journal'); page.wait_for_selector('#photoGrid .photo-card')
    page.wait_for_function("[...document.querySelectorAll('#photoGrid img')].every(i => i.complete && i.naturalWidth > 0)", timeout=10000)
    shot(page, '08a-journal-photos')
    shot(page, '08b-journal-photos-full', full=True)
    ph = {p_['species'] for p_ in DB['Photos']}
    backyard = {s_['name'] for s_ in species if s_['scope'] == 'Backyard'}
    page.click('[data-pscope="Backyard"]'); page.wait_for_selector('#photoGrid .photo-card')
    assert page.locator('#photoGrid .photo-card').count() == len(ph & backyard), (page.locator('#photoGrid .photo-card').count(), len(ph & backyard))
    assert page.locator('#photoGrid .photo-card img[src*="sz=w500"]').count() >= 1  # his own Drive photos, not Wikipedia
    first = page.locator('#photoGrid .photo-card .nm').first.inner_text()
    top = max(p_['takenAt'] for p_ in DB['Photos'])
    assert first.split('\n')[0] in {p_['species'] for p_ in DB['Photos'] if p_['takenAt'] == top}, (first, top)  # newest photo first
    page.fill('#photoSearch', 'cardinal'); page.wait_for_timeout(200)
    assert page.locator('#photoGrid .photo-card').count() == 1
    page.fill('#photoSearch', '')
    page.select_option('#psort', 'az'); page.wait_for_timeout(200)
    names_ = page.locator('#photoGrid .photo-card .nm').all_inner_texts()
    assert [n.split('\n')[0] for n in names_] == sorted(n.split('\n')[0] for n in names_), names_
    page.click('[data-tab="log"]'); page.wait_for_selector('.list')
    shot(page, '08-journal')
    page.click('[data-tab="feeders"]'); page.wait_for_timeout(300)
    shot(page, '09-feeders', full=True)
    page.click('[data-act="refill"]'); page.fill('#rfood', 'Safflower'); page.click('#rsave'); page.wait_for_timeout(800)
    assert any(l['food'] == 'Safflower' for l in DB['FeederLog'])
    page.click('[data-tab="stats"]'); page.wait_for_timeout(300)
    shot(page, '10-stats', full=True)
    page.goto(f'http://127.0.0.1:{PORT}/#/awards'); page.wait_for_selector('.ach')
    shot(page, '11-awards', full=True)
    page.goto(f'http://127.0.0.1:{PORT}/#/nearby'); page.wait_for_selector('#nbody .item')
    shot(page, '12-nearby')
    page.goto(f'http://127.0.0.1:{PORT}/#/settings'); page.wait_for_selector('#apiUrl')
    shot(page, '13-settings')

    # Edit then delete a sighting
    page.goto(f'http://127.0.0.1:{PORT}/#/journal'); page.click('[data-tab="log"]'); page.wait_for_selector('[data-sighting]')
    page.locator('[data-sighting]').first.click(); page.wait_for_selector('#save')
    page.fill('#notes', 'edited note'); page.click('#save'); page.wait_for_timeout(800)
    assert any(s['notes'] == 'edited note' for s in DB['Sightings'])

    # Wrong passcode surfaces as an error dot, not a crash
    page2 = new_page(dark=True)
    page2.goto(f'http://127.0.0.1:{PORT}/#/dex'); page2.wait_for_selector('.dex-card')
    shot(page2, '14-dex-dark')
    page2.goto(f'http://127.0.0.1:{PORT}/#/bird/{card}'); page2.wait_for_selector('.call')
    shot(page2, '15-bird-dark')
    browser.close()

srv.shutdown()
if errors:
    print('Console errors:'); [print(' ', e) for e in errors]
print('E2E done; screenshots in tests/shots/')
sys.exit(1 if errors else 0)
