"""Auto-zoom and long-press crop test with a real bird photo (darknet's eagle.jpg, downloaded at test time,
not stored in this repo). Runs the real bird-finder model in Chromium (WebGL via SwiftShader).
Run: python3 tests/zoom.py"""
import json, io, os, base64, threading, http.server, functools, urllib.request
from playwright.sync_api import sync_playwright
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
SHOTS = os.path.join(os.path.dirname(__file__), 'shots')
PORT = 8769
tmp = '/tmp/bd-zoom'; os.makedirs(tmp, exist_ok=True)
if not os.path.exists(f'{tmp}/eagle.jpg'):
    urllib.request.urlretrieve('https://raw.githubusercontent.com/pjreddie/darknet/master/data/eagle.jpg', f'{tmp}/eagle.jpg')
e = Image.open(f'{tmp}/eagle.jpg').convert('RGB')
W, H = 4000, 2667
BX, BY, BW, BH = 2600, 600, 600, 397              # where the small eagle sits in the wide frame
wide = e.resize((W, H)).filter(ImageFilter.GaussianBlur(60)); wide.paste(e.resize((BW, BH)), (BX, BY))
wide.save(f'{tmp}/IMG_wide.jpg', quality=90)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

DB = {'Sightings': [], 'Photos': [], 'Feeders': [], 'FeederLog': [], 'Settings': {'ownerName': 'Chris'}}
uploads = {}
def handle(action, p):
    if action == 'getData': return DB
    if action == 'save':
        t = DB[p['table']]; t[:] = [r for r in t if r['id'] != p['record']['id']] + [p['record']]; return p['record']
    if action == 'uploadPhoto':
        uploads[p['id']] = p
        rec = {k: p.get(k, '') for k in ['id', 'species', 'takenAt', 'sightingId', 'caption', 'sex']}; rec['fileId'] = 'up' + p['id']; DB['Photos'].append(rec); return rec
    if action == 'photoData': return {'id': p['id'], 'dataUrl': uploads[p['id']]['dataUrl']}
    return {}
def size_of(data_url):
    return Image.open(io.BytesIO(base64.b64decode(data_url.split(',', 1)[1]))).size

fails, errors = [], []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, accept_downloads=True)
    page = ctx.new_page()
    page.on('pageerror', lambda x: errors.append(str(x)))
    def backend(route):
        body = json.loads(route.request.post_data or '{}')
        route.fulfill(json={'ok': True, 'data': handle(body['action'], body.get('payload', {}))})
    page.route('https://mock.backend/**', backend)
    page.route('https://en.wikipedia.org/**', lambda r: r.fulfill(status=404))
    page.route('https://drive.google.com/thumbnail**', lambda r: r.fulfill(status=404))
    page.route('https://lh3.googleusercontent.com/**', lambda r: r.fulfill(status=404))
    page.route('https://api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.route('https://archive-api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.add_init_script("localStorage.setItem('bd.api','https://mock.backend/exec');localStorage.setItem('bd.pass','robin');")

    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    page.fill('#pickQ', 'bald'); page.click('[data-pick="Bald Eagle"]')
    page.set_input_files('#file', f'{tmp}/IMG_wide.jpg')
    page.wait_for_selector('#thumbs .t-zoom, #thumbs .t.ok:not(:has(.t-tag))', timeout=180000)
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(SHOTS, 'z1-log-zoomed.png'))
    check(page.locator('#thumbs .t-zoom.on').count() == 1, 'Bird found and the thumbnail shows the zoomed crop')
    page.click('#saveBtn')
    page.wait_for_selector('.card-stage', timeout=15000); page.wait_for_timeout(1500)
    page.screenshot(path=os.path.join(SHOTS, 'z2-card-zoomed.png'))
    page.wait_for_timeout(1500)
    crop = next((u for k, u in uploads.items() if k.endswith('-crop')), None)
    full = next((u for k, u in uploads.items() if not k.endswith('-crop')), None)
    check(full is not None and size_of(full['dataUrl']) == (2400, 1600), f'Full frame kept at 2400px ({full and size_of(full["dataUrl"])})')
    if crop:
        cw, ch = size_of(crop['dataUrl'])
        check(abs(cw / ch - 4 / 3) < 0.02, f'Crop is 4:3 ({cw}x{ch})')
        check(cw >= 650, f'Crop cut from the full-resolution file ({cw}px wide; cutting it from the 2400px copy would give ~{round(cw * 2400 / W)}px)')
        check(cw <= 1600, 'Crop no larger than 1600px')
    else: check(False, 'A -crop photo was uploaded')
    check(crop and crop['takenAt'] == full['takenAt'], 'Crop and full frame share the same time')
    page.click('.card-actions [data-a="close"]')

    # Journal counts the pair as one photo; bird page shows both; the lightbox long-press crop
    page.goto(f'http://127.0.0.1:{PORT}/#/journal'); page.wait_for_selector('#pscope')
    page.click('[data-pscope="County"]'); page.wait_for_selector('#photoGrid .photo-card')
    check(page.locator('#photoGrid .photo-card .count em').inner_text() == '1', 'Crop + full frame count as one photo')
    page.locator('#photoGrid .photo-card').first.click(); page.wait_for_selector('.photo-grid [data-photo]')
    check(page.locator('.photo-grid [data-photo]').count() == 2, 'Bird page shows the crop and the full frame')
    page.locator('.photo-grid [data-photo]').first.click(); page.wait_for_selector('.lightbox')
    check(page.locator('.lightbox [data-a="full"]').count() == 1, 'Zoomed photo offers the full photo')
    page.click('.lightbox [data-a="full"]'); page.wait_for_timeout(400)
    img = page.locator('.lightbox .lb-photo'); page.wait_for_function("document.querySelector('.lightbox .lb-photo').naturalWidth > 0", timeout=10000)
    bb = img.bounding_box()
    px, py = bb['x'] + bb['width'] * (BX + BW / 2) / W, bb['y'] + bb['height'] * (BY + BH / 2) / H
    page.mouse.move(px, py); page.mouse.down(); page.wait_for_timeout(800); page.mouse.up()
    page.wait_for_selector('.cropper .crop-box', timeout=120000); page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(SHOTS, 'z3-longpress-crop.png'))
    z0 = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.cropper .crop-frame')).getPropertyValue('--z'))")
    check(z0 > 1.5, f'Crop screen opens zoomed in on the bird (x{z0:.1f})')
    # pinch out with two fingers on the photo (outside the box)
    st = page.locator('.cropper .crop-stage').bounding_box()
    page.evaluate('''([x, y]) => { const s = document.querySelector('.cropper .crop-stage');
      const ev = (t, id, px) => s.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: px, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
      ev('pointerdown', 1, x - 30); ev('pointerdown', 2, x + 30);
      for (let i = 1; i <= 5; i++) { ev('pointermove', 1, x - 30 - i * 15); ev('pointermove', 2, x + 30 + i * 15); }
      ev('pointerup', 1, x - 105); ev('pointerup', 2, x + 105); }''', [st['x'] + 30 + 80, st['y'] + 40])
    z1 = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.cropper .crop-frame')).getPropertyValue('--z'))")
    check(z1 > z0 * 1.5, f'Pinch zooms in further (x{z0:.1f} -> x{z1:.1f})')
    page.click('.cropper [data-a="fit"]')
    z2 = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.cropper .crop-frame')).getPropertyValue('--z'))")
    check(z2 == 1, 'Whole photo button zooms back out')
    page.screenshot(path=os.path.join(SHOTS, 'z3b-crop-whole.png'))
    hint = page.locator('#cropHint').inner_text()
    check('Couldn' not in hint, 'Long-press snapped to the bird')
    fr = page.locator('.cropper .crop-frame').bounding_box(); bx = page.locator('.cropper .crop-box').bounding_box()
    rel = [(bx['x'] - fr['x']) / fr['width'] * W, (bx['y'] - fr['y']) / fr['height'] * H, bx['width'] / fr['width'] * W, bx['height'] / fr['height'] * H]
    inter = max(0, min(rel[0] + rel[2], BX + BW) - max(rel[0], BX)) * max(0, min(rel[1] + rel[3], BY + BH) - max(rel[1], BY))
    check(inter / (BW * BH) > 0.6 and rel[2] * rel[3] < 4 * BW * BH, f'Box is tight around the bird ({[round(v) for v in rel]})')
    # drag the SE corner outwards, then save
    se = page.locator('.cropper .crop-box [data-h="se"]').bounding_box()
    page.mouse.move(se['x'] + 10, se['y'] + 10); page.mouse.down(); page.mouse.move(se['x'] + 40, se['y'] + 30, steps=5); page.mouse.up()
    bx2 = page.locator('.cropper .crop-box').bounding_box()
    check(bx2['width'] > bx['width'] + 20, 'Corner handle resizes the box')
    with page.expect_download() as dl:
        page.click('.cropper [data-a="save"]')
    path = dl.value.path(); im = Image.open(path)
    check(dl.value.suggested_filename.startswith('Bald Eagle crop') and im.format == 'JPEG', f'Saved {dl.value.suggested_filename} {im.size}')
    page.click('.cropper [data-a="cancel"]'); page.wait_for_timeout(300)
    page.keyboard.press('Escape')

    # An older photo without a zoomed copy gets a "Zoom in" button
    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    page.fill('#pickQ', 'red-tailed'); page.click('[data-pick="Red-tailed Hawk"]')
    page.set_input_files('#file', f'{tmp}/IMG_wide.jpg')
    page.wait_for_selector('#thumbs .t-zoom', timeout=180000)
    page.click('#thumbs .t-zoom')  # use the full photo only
    page.click('#saveBtn'); page.wait_for_selector('.card-stage', timeout=15000); page.wait_for_timeout(800)
    page.click('.card-actions [data-a="close"]'); page.wait_for_timeout(1500)
    hawk = [k for k, u in uploads.items() if u['species'] == 'Red-tailed Hawk']
    check(len(hawk) == 1 and not hawk[0].endswith('-crop'), f'Full photo only when Zoomed is switched off ({hawk})')
    n = page.evaluate("fetch('data/species.json').then(r=>r.json()).then(a=>a.find(s=>s.name==='Red-tailed Hawk').n)")
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{n}'); page.wait_for_selector('.photo-grid [data-photo]')
    page.locator('.photo-grid [data-photo]').first.click(); page.wait_for_selector('.lightbox [data-a="autozoom"]')
    page.click('.lightbox [data-a="autozoom"]')
    page.wait_for_function("document.querySelector('.lightbox [data-a=\"full\"]')", timeout=180000)
    check(hawk[0] + '-crop' in uploads, 'Zoom in made a zoomed copy of the older photo')
    page.screenshot(path=os.path.join(SHOTS, 'z4-zoom-older.png'))
    browser.close()
check(not errors, 'no page errors ' + '; '.join(errors))
srv.shutdown()
print('\n' + ('ALL PASS' if not fails else f'{len(fails)} FAILED'))
raise SystemExit(1 if fails else 0)
