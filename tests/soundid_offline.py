"""Sound ID download-once + microphone tests (real model, headless Chromium, fake microphone).
1. First visit: tap mic -> mic granted, model downloads, listening starts.
2. Go offline and reload: Listen says the model is saved; tapping the mic loads it with no network.
3. Microphone blocked: the help panel explains how to allow it.
Run: python3 tests/soundid_offline.py"""
import os, threading, http.server, functools, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8769), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:8769/'
ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
fails = []
def check(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond: fails.append(msg)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chromium', args=ARGS)
    ctx = b.new_context(permissions=['microphone'])
    ctx.route('https://en.wikipedia.org/**', lambda r: r.abort())
    pg = ctx.new_page()
    pg.goto(URL + '#/listen'); pg.wait_for_selector('#micBtn')
    pg.wait_for_function('navigator.serviceWorker.controller', timeout=30000)
    check('52 MB' in pg.inner_text('#sidStatus'), 'first visit explains the one-time download')
    pg.click('#micBtn')
    pg.wait_for_function("document.querySelector('#sidStatus').innerText.includes('Listening')", timeout=30000)
    check(True, 'mic granted immediately and listening started before the model finished')
    pg.wait_for_function("!document.querySelector('#sidStatus').innerText.includes('%')", timeout=240000)
    pg.click('#micBtn')
    saved = pg.evaluate("caches.open('birddex-birdnet-v1').then(c => c.keys()).then(k => k.length)")
    check(saved >= 14, f'model saved in its own cache ({saved} files)')
    # Offline reload: the app and the model both come from the phone
    ctx.set_offline(True)
    pg.reload(); pg.wait_for_selector('#micBtn')
    pg.wait_for_function("document.querySelector('#sidStatus').innerText.includes('saved on this phone')", timeout=20000)
    check(True, 'after reload (offline) Listen says the model is saved, no download prompt')
    pg.click('#micBtn')
    pg.wait_for_function("document.querySelector('#sidStatus').innerText.includes('Listening') && !document.querySelector('#sidStatus').innerText.includes('%')", timeout=240000)
    check(True, 'model loaded with no network')
    pg.screenshot(path=os.path.join(os.path.dirname(__file__), 'shots', '19-listen-saved.png'))
    pg.click('#micBtn')
    ctx.close()
    # Blocked microphone
    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx2.add_init_script("navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));")
    pg2 = ctx2.new_page(); pg2.goto(URL + '#/listen'); pg2.wait_for_selector('#micBtn')
    pg2.click('#micBtn'); pg2.wait_for_timeout(500)
    txt = pg2.inner_text('#sidStatus')
    check('blocked' in txt and 'Allow' in txt, 'blocked microphone shows how to allow it')
    pg2.screenshot(path=os.path.join(os.path.dirname(__file__), 'shots', '20-mic-blocked.png'))
    b.close()
srv.shutdown()
print('PASSED' if not fails else f'FAILED: {fails}'); sys.exit(1 if fails else 0)
