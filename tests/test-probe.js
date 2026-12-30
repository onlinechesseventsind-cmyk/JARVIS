// Debug probe: shows each tab's state (video, fullscreen, visibility, scroll) in the assistant's Brave.
const { chromium } = require('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let b = null;
  for (let attempt = 1; attempt <= 3 && !b; attempt++) {
    try {
      b = await chromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 25000 });
    } catch (e) {
      console.log(`connect attempt ${attempt} failed: ${e.message.split('\n')[0]}`);
      await sleep(1500);
    }
  }
  if (!b) process.exit(1);
  const pages = b.contexts()[0].pages();
  for (const p of pages) {
    const info = await p.evaluate(() => {
      const v = document.querySelector('video');
      return {
        title: document.title, url: location.href, vis: document.visibilityState,
        video: !!v, paused: v ? v.paused : null, time: v ? Math.round(v.currentTime) : null,
        fullscreen: !!document.fullscreenElement,
        scrollY: Math.round(window.scrollY), pageH: document.documentElement.scrollHeight,
      };
    }).catch((e) => ({ err: e.message }));
    console.log(JSON.stringify(info));
  }
  process.exit(0); // do NOT call browser.close(): it would close Brave
})();
