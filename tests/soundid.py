"""Sound ID test: loads the real BirdNET model in headless Chromium (software WebGL) and checks that a
3-second Black-capped Chickadee clip (from georg95/birdnet-web) is reported as Carolina Chickadee via the stand-in map.
Run: python3 tests/soundid.py   (~20-60 s)"""
import os, shutil, tempfile, threading, http.server, functools, json, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
tmp = tempfile.mkdtemp()
shutil.copytree(ROOT, os.path.join(tmp, 'site'))
site = os.path.join(tmp, 'site')
shutil.copy(os.path.join(os.path.dirname(__file__), 'fixtures', 'chickadee-3s.json'), os.path.join(site, 'birdnet', 'wave.json'))
open(os.path.join(site, 'sid.html'), 'w').write("""<!DOCTYPE html><body><script>
const w = new Worker('birdnet/birdnet-worker.js');
w.onmessage = async ({ data }) => {
  if (data.message === 'error') window.RESULT = { error: data.error };
  if (data.message === 'ready') w.postMessage({ message: 'predict', pcm: new Float32Array(await fetch('birdnet/wave.json').then(r => r.json())), minConf: 0.05 });
  if (data.message === 'results') window.RESULT = data.results;
};</script></body>""")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8768), functools.partial(Q, directory=site))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chromium', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(); pg.goto('http://127.0.0.1:8768/sid.html')
    pg.wait_for_function('window.RESULT', timeout=240000)
    res = pg.evaluate('window.RESULT'); b.close()
srv.shutdown(); shutil.rmtree(tmp)
print(json.dumps(res)[:300])
ok = isinstance(res, list) and res and res[0]['name'] == 'Carolina Chickadee' and res[0]['confidence'] > 0.5
print('Sound ID test', 'PASSED' if ok else 'FAILED'); sys.exit(0 if ok else 1)
