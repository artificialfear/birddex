"""v1.8 tests: heard-only logging (log sheet + one-tap from Sound ID with a real chickadee recording as the
fake microphone), Dex/bird-page heard markers, seeing a heard bird later, and "Report a problem".
Run: python3 tests/heard_report.py"""
import json, os, threading, http.server, functools, wave, struct
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
SHOTS = os.path.join(os.path.dirname(__file__), 'shots')
PORT = 8773
import re
VERSION = re.search(r"VERSION = '([\d.]+)'", open(os.path.join(ROOT, 'js', 'util.js')).read()).group(1)
pcm = json.load(open(os.path.join(os.path.dirname(__file__), 'fixtures', 'chickadee-3s.json')))
WAV = '/tmp/bd-chickadee.wav'
with wave.open(WAV, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000)
    w.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(v * 32767)))) for v in pcm * 3))

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

DB = {'Sightings': [], 'Photos': [], 'Feeders': [], 'FeederLog': [], 'Settings': {'ownerName': 'Chris'}}
reports = []
support_report = {'on': True}
def handle(action, p):
    if action == 'getData': return DB
    if action == 'save':
        t = DB[p['table']]; t[:] = [r for r in t if r['id'] != p['record']['id']] + [p['record']]; return p['record']
    if action == 'report':
        if not support_report['on']: raise Exception('Unknown action: report')
        reports.append(p); return {'saved': True}
    return {}

fails, errors = [], []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-audio-capture={WAV}',
                                                            '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['microphone'])
    page = ctx.new_page()
    page.on('pageerror', lambda x: errors.append(str(x)))
    def backend(route):
        body = json.loads(route.request.post_data or '{}')
        try: route.fulfill(json={'ok': True, 'data': handle(body['action'], body.get('payload', {}))})
        except Exception as e: route.fulfill(json={'ok': False, 'error': str(e)})
    page.route('https://mock.backend/**', backend)
    page.route('https://en.wikipedia.org/**', lambda r: r.fulfill(status=404))
    page.route('https://api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.route('https://archive-api.open-meteo.com/**', lambda r: r.fulfill(json={'hourly': {'time': [], 'temperature_2m': [], 'weather_code': []}}))
    page.add_init_script("localStorage.setItem('bd.api','https://mock.backend/exec');localStorage.setItem('bd.pass','robin');")
    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')

    # --- heard only from the log sheet
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    page.fill('#pickQ', 'barred owl'); page.click('[data-pick="Barred Owl"]')
    page.click('[data-how="1"]')
    check(not page.locator('#photoField').is_visible(), 'Heard only hides the photo section')
    page.screenshot(path=os.path.join(SHOTS, 'h1-log-heard.png'))
    page.click('#saveBtn'); page.wait_for_selector('.celebrate', timeout=8000)
    check('heard' in page.locator('.celebrate .kicker').inner_text().lower(), 'Celebration says the new species was heard')
    page.screenshot(path=os.path.join(SHOTS, 'h2-celebrate-heard.png'))
    page.click('.celebrate .btn'); page.wait_for_timeout(1500)
    owl = [s for s in DB['Sightings'] if s['species'] == 'Barred Owl']
    check(len(owl) == 1 and owl[0].get('heard') == '1' and owl[0].get('sex') == '', f'Saved as heard ({owl})')
    page.fill('#dexSearch', 'barred owl'); page.wait_for_timeout(300)
    check(page.locator('.dex-card.heard-only .status .heard').count() == 1, 'Dex card shows the heard-only marker')
    page.click('[data-filter="heard"]'); page.wait_for_timeout(200)
    check(page.locator('.dex-grid .dex-card').count() == 1, 'Heard-only filter finds it')
    check('heard only' in page.locator('.progress-card .legend').inner_text().lower(), 'Dex progress counts heard-only birds')
    page.screenshot(path=os.path.join(SHOTS, 'h3-dex-heard.png'))
    page.click('[data-filter="all"]'); page.fill('#dexSearch', '')
    owl_n = page.evaluate("fetch('data/species.json').then(r=>r.json()).then(a=>a.find(s=>s.name==='Barred Owl').n)")
    page.goto(f'http://127.0.0.1:{PORT}/#/bird/{owl_n}'); page.wait_for_selector('.status-box')
    check('Heard only' in page.locator('.status-box').first.inner_text(), 'Bird page says Heard only')
    # now see it: no longer heard-only, earns the rest of the XP
    page.click('#fab'); page.wait_for_selector('#pickList .item')
    page.fill('#pickQ', 'barred owl'); page.click('[data-pick="Barred Owl"]')
    page.click('#saveBtn'); page.wait_for_timeout(1500)
    page.goto(f'http://127.0.0.1:{PORT}/#/dex'); page.wait_for_selector('.dex-card')
    page.fill('#dexSearch', 'barred owl'); page.wait_for_timeout(300)
    check(page.locator('.dex-card.heard-only').count() == 0 and page.locator('.dex-card.seen').count() == 1, 'Seeing it later removes the heard-only marker')
    page.fill('#dexSearch', '')

    # --- one tap "Heard" from Sound ID (real model, chickadee recording as the microphone)
    page.goto(f'http://127.0.0.1:{PORT}/#/listen'); page.wait_for_selector('#micBtn')
    page.click('#micBtn')
    page.wait_for_selector('[data-heard="Carolina Chickadee"]', timeout=240000)
    page.screenshot(path=os.path.join(SHOTS, 'h4-soundid-heard.png'))
    page.click('[data-heard="Carolina Chickadee"]'); page.wait_for_timeout(1200)
    ch = [s for s in DB['Sightings'] if s['species'] == 'Carolina Chickadee']
    check(len(ch) == 1 and ch[0]['heard'] == '1' and 'Sound ID' in ch[0]['notes'], f'One tap logged the chickadee as heard ({ch})')
    check(page.locator('.det', has_text='Carolina Chickadee').locator('text=✓ Heard').count() >= 1 or page.locator('text=✓ Heard').count() >= 1, 'Button changes to ✓ Heard')
    page.click('#micBtn')

    # --- Report a problem
    page.goto(f'http://127.0.0.1:{PORT}/#/settings'); page.wait_for_selector('#report')
    page.click('#report'); page.wait_for_selector('#repNote')
    page.wait_for_function("document.querySelector('#repPreview').textContent.startsWith('{')", timeout=10000)
    page.fill('#repNote', 'Test: photo was blank')
    page.screenshot(path=os.path.join(SHOTS, 'h5-report.png'))
    page.click('#repSend'); page.wait_for_timeout(1500)
    check(len(reports) == 1, 'Report sent to the Sheet')
    if reports:
        r = reports[0]; d = json.loads(r['details'])
        check(r['note'] == 'Test: photo was blank' and r['version'] == VERSION, 'Report has the note and version')
        check(d['microphone'] in ('granted', 'prompt', 'denied', 'unknown') and 'mic=' in r['summary'], f"Report has mic state ({d['microphone']}) and summary")
        check(any(l['kind'] == 'soundid' for l in d['log']), 'Report log includes Sound ID events')
        check('robin' not in r['details'] and 'mock.backend' not in r['details'], 'Report never includes the passcode or backend URL')
    # old backend without "report": tells him to copy instead
    support_report['on'] = False
    page.click('#report'); page.wait_for_selector('#repNote'); page.wait_for_timeout(500)
    page.click('#repSend'); page.wait_for_timeout(1200)
    check(page.locator('.toast', has_text='Copy report').count() >= 1, 'Old backend: suggests Copy report')
    browser.close()
check(not errors, 'no page errors ' + '; '.join(errors))
srv.shutdown()
print('\n' + ('ALL PASS' if not fails else f'{len(fails)} FAILED'))
raise SystemExit(1 if fails else 0)
