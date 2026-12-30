// Tests the real flow: search on YouTube, then "play first video".
const { chromium } = require('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cmd(text, speak = false) {
  const t0 = Date.now();
  const res = await fetch('http://127.0.0.1:7777/api/command', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, speak }),
  });
  const data = await res.json();
  console.log(`[${Date.now() - t0}ms] > ${text}\n    < ${data.reply}`);
}
(async () => {
  await cmd('open youtube and search lofi songs');
  await sleep(9000);
  await cmd('play first video');
  await sleep(3000);
  let b = null;
  for (let i = 0; i < 3 && !b; i++) {
    try { b = await chromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 25000 }); }
    catch (e) { console.log('probe connect retry:', e.message.split('\n')[0]); await sleep(1000); }
  }
  if (!b) return process.exit(1);
  for (const p of b.contexts()[0].pages()) {
    const s = await p.evaluate(() => {
      const v = document.querySelector('video');
      return { title: document.title, url: location.href.slice(0, 80), video: !!v, paused: v ? v.paused : null, t: v ? Math.round(v.currentTime) : null };
    }).catch((e) => ({ err: e.message }));
    console.log(JSON.stringify(s));
  }
  process.exit(0);
})();
