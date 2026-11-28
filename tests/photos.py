"""Photo pipeline test: HEIC and Canon RAW photos convert on pick, unreadable files are flagged
(never silently dropped), the Bird of the Day shows a real image, and Drive photos fall back
thumbnail -> lh3 -> backend copy when a link fails.
Run: python3 tests/photos.py"""
import json, io, os, base64, random, threading, http.server, functools, datetime as dt
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
import pillow_heif

ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
SHOTS = os.path.join(os.path.dirname(__file__), 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8767

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def img(seed, w, h):
    r = random.Random(seed); c = tuple(r.randint(60, 220) for _ in range(3))
    im = Image.new('RGB', (w, h), c); d = ImageDraw.Draw(im)
    d.ellipse([w * .3, h * .3, w * .7, h * .75], fill=(240, 120, 30))
    return im
def jpeg(seed, w=400, h=300):
    b = io.BytesIO(); img(seed, w, h).save(b, 'JPEG', quality=80); return b.getvalue()

tmp = '/tmp/bd-photos'; os.makedirs(tmp, exist_ok=True)
pillow_heif.register_heif_opener()
img('heic', 3024, 4032).save(f'{tmp}/IMG_0042.HEIC', format='HEIF', quality=70)
# Fake Canon CR3: container junk, small thumbnail JPEG, more junk, 1800px preview JPEG, raw junk.
rnd = random.Random(7)
junk = lambda n: bytes(rnd.randrange(0, 0xD8) for _ in range(n))  # no 0xFF bytes, so no false JPEG starts
with open(f'{tmp}/IMG_1234.CR3', 'wb') as f:
    f.write(b'\x00\x00\x00\x18ftypcrx ' + junk(5000) + jpeg('thumb', 160, 120) + junk(20000) + jpeg('preview', 1800, 1200) + junk(200000))
with open(f'{tmp}/broken.jpg', 'wb') as f: f.write(junk(50000))

species = json.load(open(os.path.join(ROOT, 'data', 'species.json')))
DB = {'Sightings': [], 'Feeders': [], 'FeederLog': [], 'Settings': {'ownerName': 'Chris'}, 'Photos': [
    {'id': 'pA', 'species': 'Northern Cardinal', 'fileId': 'GOODLH3', 'takenAt': '2026-11-01T08:00', 'sightingId': '', 'caption': '', 'sex': '', 'createdAt': ''},
    {'id': 'pB', 'species': 'Carolina Wren', 'fileId': 'ALLBAD', 'takenAt': '2026-11-01T08:00', 'sightingId': '', 'caption': '', 'sex': '', 'createdAt': ''}]}
for p in DB['Photos']:
    DB['Sightings'].append({'id': 's' + p['id'], 'ts': p['takenAt'], 'species': p['species'], 'count': '1', 'feederId': '', 'notes': '', 'tempF': '', 'weather': '', 'createdAt': '', 'sex': ''})
uploads = []

def handle(action, p):
    if action == 'getData': return DB
    if action == 'save':
        t = DB[p['table']]; t[:] = [r for r in t if r['id'] != p['record']['id']] + [p['record']]; return p['record']
    if action == 'uploadPhoto':
        uploads.append(p)
        rec = {k: p.get(k, '') for k in ['id', 'species', 'takenAt', 'sightingId', 'caption', 'sex']}; rec['fileId'] = 'up' + p['id']; DB['Photos'].append(rec); return rec
    if action == 'photoData':
        return {'id': p['id'], 'dataUrl': 'data:image/jpeg;base64,' + base64.b64encode(jpeg('pd' + p['id'], 900, 600)).decode()}
    if action == 'ping': return {}
    raise Exception('unknown ' + action)

errors, fails = [], []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    def backend(route):
        body = json.loads(route.request.post_data or '{}')
        try: route.fulfill(json={'ok': True, 'data': handle(body['action'], body.get('payload', {}))})
        except Exception as e: route.fulfill(json={'ok': False, 'error': str(e)})
    page.route('https://mock.backend/**', backend)
    page.route('https://en.wikipedia.org/**', lambda r: r.fulfill(json={'type': 'standard', 'description': 'Species of bird', 'thumbnail': {'source': f'https://img.mock/{abs(hash(r.request.url)) % 997}/330px-x.jpg'}, 'originalimage': {'source': 'https://img.mock/o/orig.jpg', 'width': 1200}, 'content_urls': {'desktop': {'page': 'https://en.wikipedia.org/wiki/Bird'}}}))
    page.route('https://img.mock/**', lambda r: r.fulfill(body=jpeg(r.request.url, 400, 300), content_type='image/jpeg'))
    page.route('https://drive.google.com/thumbnail**', lambda r: r.fulfill(status=403))  # Drive link failing
    page.route('https://lh3.googleusercontent.com/**', lambda r: r.fulfill(body=jpeg('lh3'), content_type='image/jpeg') if 'GOODLH3' in r.request.url else r.fulfill(status=404))
    page.route('https://api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.route('https://archive-api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.add_init_script("localStorage.setItem('bd.api','https://mock.backend/exec');localStorage.setItem('bd.pass','robin');")

    page.goto(f'http://127.0.0.1:{PORT}/#/dex')
    page.wait_for_selector('.dex-card')
    # Bird of the Day shows a real picture
    try:
        page.wait_for_function("(() => { const i = document.querySelector('.botd-img img'); return i && i.complete && i.naturalWidth > 0 && !i.classList.contains('pending'); })()", timeout=10000)
        check(True, 'Bird of the Day image loads')
    except Exception: print(page.evaluate("document.querySelector('.botd')?.outerHTML")); check(False, "Bird of the Day image loads")
    # Drive fallbacks
    page.fill('#dexSearch', 'cardinal'); page.wait_for_timeout(300)
    try:
        page.wait_for_function("(() => { const i = document.querySelector('.dex-card img[data-pid=\"pA\"]'); return i && i.naturalWidth > 0 && i.src.includes('lh3'); })()", timeout=8000)
        check(True, 'Drive thumbnail failure falls back to lh3 link')
    except Exception: check(False, 'Drive thumbnail failure falls back to lh3 link')
    page.fill('#dexSearch', 'carolina wren'); page.wait_for_timeout(300)
    try:
        page.wait_for_function("(() => { const i = document.querySelector('.dex-card img[data-pid=\"pB\"]'); return i && i.naturalWidth > 0 && i.src.startsWith('data:'); })()", timeout=8000)
        check(True, 'Both Drive links failing falls back to the backend copy')
    except Exception: check(False, 'Both Drive links failing falls back to the backend copy')
    page.fill('#dexSearch', '')

    # Log a new bird with HEIC + RAW + a broken file
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    page.fill('#pickQ', 'hermit'); page.click('[data-pick="Hermit Thrush"]')
    page.set_input_files('#file', [f'{tmp}/IMG_0042.HEIC', f'{tmp}/IMG_1234.CR3', f'{tmp}/broken.jpg'])
    page.wait_for_function("document.querySelectorAll('#thumbs .t.reading').length === 0 && document.querySelectorAll('#thumbs .t').length === 3", timeout=30000)
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(SHOTS, 'p1-log-formats.png'))
    dims = page.evaluate("[...document.querySelectorAll('#thumbs .t.ok img')].map(i => [i.naturalWidth, i.naturalHeight])")
    check(len(dims) == 2, f'HEIC and CR3 both converted ({dims})')
    check(any(d == [1800, 2400] for d in dims), 'HEIC converted to a 2400px JPEG')
    check(any(d == [1800, 1200] for d in dims), 'CR3 used its large embedded preview, not the tiny thumbnail')
    check(page.locator('#thumbs .t.bad').count() == 1, 'Unreadable file is flagged on its thumbnail')
    page.click('#saveBtn')
    page.wait_for_selector('.card-stage', timeout=30000)
    page.wait_for_timeout(1500)
    page.screenshot(path=os.path.join(SHOTS, 'p2-card.png'))
    page.wait_for_function("document.querySelector('.sync-dot') === null || true")
    page.wait_for_timeout(2000)
    check(len(uploads) == 2 and all(u['dataUrl'].startswith('data:image/jpeg') for u in uploads), f'2 photos uploaded as JPEG ({len(uploads)})')
    cached = page.evaluate("""new Promise(res => { const r = indexedDB.open('birddex'); r.onsuccess = () => { const t = r.result.transaction('kv').objectStore('kv').getAllKeys(); t.onsuccess = () => res(t.result.filter(k => String(k).startsWith('pd:')).length); }; })""")
    check(cached >= 2, f'Uploaded photos keep a copy on the phone ({cached})')
    browser.close()

check(not errors, 'no page errors ' + ('; '.join(errors) if errors else ''))
srv.shutdown()
print('\n' + ('ALL PASS' if not fails else f'{len(fails)} FAILED'))
raise SystemExit(1 if fails else 0)
