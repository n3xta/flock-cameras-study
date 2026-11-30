#!/usr/bin/env node
// Walks a scrollytelling page built from assets/template.html, in real time.
// For every step: scrolls its card to the trigger line, captures one frame mid-transition and one settled,
// and prints the engine state. Drives Chrome over its debugging port because headless --screenshot drops
// fixed layers after a scroll, and --virtual-time-budget does not run animation frames.
//
// Usage: node walk.mjs /abs/path/page.html /abs/out/dir [width,height]
//        CHROME=/path/to/chrome overrides the browser binary. Needs Node 22+ (built-in WebSocket).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';

const [,, file, out, size = '1512,773'] = process.argv;
if (!file || !out) { console.error('usage: node walk.mjs /abs/page.html /abs/out/dir [width,height]'); process.exit(1); }
const bin = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!bin) { console.error('Chrome not found; set CHROME=/path/to/chrome'); process.exit(1); }
mkdirSync(out, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${out}/.chrome-profile`, `--window-size=${size}`, '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch {} }
  if (!target) throw new Error('Chrome did not open a debugging target');
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pending = new Map(), errors = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value).join(' '));
  };
  const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result.result.value; };
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'file://' + file }); await sleep(1500);
  const ids = JSON.parse(await ev('JSON.stringify(STEPS.map(s => s.id))'));
  const state = `JSON.stringify({step: STEPS[stepIdx].id, scene: sceneName, alpha: +sceneAlpha.toFixed(2), x: Math.round(cur.x), y: Math.round(cur.y), span: Math.round(cur.span), pitch: +cur.pitch.toFixed(2), labels: document.querySelectorAll('.labels .on').length})`;
  await shot('00-top');
  console.log('top      ', await ev(state));
  for (const [i, sid] of ids.entries()) {
    const n = String(i + 1).padStart(2, '0');
    // Card top at 80% of the viewport: just past the 85% trigger line.
    await ev(`(() => { const el = document.getElementById('step-${sid}'); scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.8); })()`);
    await sleep(600); await shot(`${n}-${sid}-a-mid`);
    // Then centre the card, as a reader would, and let everything settle.
    await ev(`(() => { const el = document.getElementById('step-${sid}'); scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight / 2 + el.offsetHeight / 2); })()`);
    await sleep(2400); await shot(`${n}-${sid}-b-settled`);
    const s = JSON.parse(await ev(state));
    console.log((s.step === sid ? 'ok       ' : 'MISMATCH ') + JSON.stringify(s));
  }
  console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
  ws.close();
} finally { chrome.kill(); }
