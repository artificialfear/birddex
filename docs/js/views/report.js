// "Report a problem" sheet.
import { esc, toast, icon } from '../util.js';
import { state, config, api, pendingOps } from '../store.js';
import { snapshot, summarize } from '../diag.js';
import { sheet } from './log.js';

export async function openReport(context = '') {
  const s = sheet(`<div class="sheet-head"><h3>Report a problem</h3><button class="icon-btn" data-close aria-label="Close">${icon.close}</button></div>
    <p class="small muted" style="margin-top:0">This sends a short technical report to Mat’s Birddex Sheet: app version, browser, microphone and storage status, anything waiting to upload, and recent errors. It doesn’t include photos or your passcode.</p>
    <label class="field"><span>What happened?</span><textarea class="input" id="repNote" rows="4" placeholder="e.g. I picked a photo from my Canon and the card was blank">${esc(context)}</textarea></label>
    <details class="small muted" style="margin:8px 0"><summary>See what will be sent</summary><pre id="repPreview" style="white-space:pre-wrap;font-size:11px;max-height:220px;overflow:auto">Gathering…</pre></details>
    <div class="row"><button class="btn grow" id="repCopy">Copy report</button><button class="btn primary grow" id="repSend">Send report</button></div>`);
  const el = s.el;
  const snap = await snapshot({ state, config, pendingOps });
  const pre = el.querySelector('#repPreview');
  if (pre) pre.textContent = JSON.stringify(snap, null, 2);
  const text = () => `Birddex problem report\n${el.querySelector('#repNote').value}\n\n${summarize(snap)}\n\n${JSON.stringify(snap, null, 2)}`;
  el.querySelector('#repCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text()); toast('Copied. Paste it into a text to Mat'); } catch { toast('Couldn’t copy on this phone'); }
  });
  el.querySelector('#repSend').addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Sending…';
    try {
      if (!config.api) throw new Error('Not connected to the Birddex Sheet');
      await api('report', { version: snap.version, browser: snap.browser, note: el.querySelector('#repNote').value.trim(), summary: summarize(snap), details: JSON.stringify(snap) });
      toast('Report sent. Thanks!', 3000);
      s.close();
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Send report';
      toast(/Unknown action/.test(err.message) ? 'The Sheet needs an update to receive reports. Use “Copy report” for now.' : `Couldn’t send (${err.message}). Use “Copy report” instead.`, 5000);
    }
  });
}
