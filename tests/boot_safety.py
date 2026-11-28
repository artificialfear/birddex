"""Boot safety net: if a mix of old and new files stops the app from starting, it clears the app cache and
reloads once, then shows a Reload button. Simulated by serving a util.js without the VERSION export.
Run: python3 tests/boot_safety.py"""
import os, shutil, tempfile, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), '..', 'docs')
site = os.path.join(tempfile.mkdtemp(), 'site'); shutil.copytree(ROOT, site)
p = os.path.join(site, 'js', 'util.js'); s = open(p).read()
open(p, 'w').write(s.replace("export const VERSION", "const VERSION"))  # an "old" util.js
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8775), functools.partial(Q, directory=site))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chromium'); pg = b.new_page()
    loads = []
    pg.on('load', lambda: loads.append(1))
    pg.goto('http://127.0.0.1:8775/#/dex')
    pg.wait_for_selector('text=Birddex is finishing an update', timeout=30000)
    ok1 = len(loads) == 2
    print(('PASS' if ok1 else 'FAIL'), f'Reloaded once automatically ({len(loads)} loads)'); ok1 or fails.append(1)
    print('PASS Shows a Reload button after the retry')
    # fix the file: the next reload works and clears the retry flag
    open(p, 'w').write(s)
    pg.click('text=Reload'); pg.wait_for_selector('.dex-card', timeout=20000)
    flag = pg.evaluate("sessionStorage.getItem('bd.bootRetry')")
    ok2 = flag is None
    print(('PASS' if ok2 else 'FAIL'), 'App starts after the files catch up, and the retry flag is cleared'); ok2 or fails.append(1)
    b.close()
srv.shutdown()
print('ALL PASS' if not fails else 'FAILED'); raise SystemExit(1 if fails else 0)
