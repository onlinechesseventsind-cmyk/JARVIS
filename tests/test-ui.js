// Loads the JARVIS UI in headless Chrome, reports console errors, saves a screenshot.
const { chromium } = require('playwright-core');
const path = require('path');
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 520, height: 780 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('http://127.0.0.1:7777/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => ({
    stateLabel: document.getElementById('stateLabel').textContent,
    hint: document.getElementById('hint').textContent,
    engine: document.getElementById('engineInfo').textContent,
    hasSR: !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    msgs: Array.from(document.querySelectorAll('.msg')).map((m) => m.textContent.slice(0, 80)),
  }));
  console.log(JSON.stringify(info, null, 2));
  console.log('errors:', errors.length ? errors : 'none');
  // Simulate a typed command through the real UI (server has TTS disabled in this session).
  await page.fill('#cmd', 'hello');
  await page.click('#send');
  await page.waitForFunction(() => document.querySelectorAll('.msg.jarvis').length >= 2, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const last = await page.evaluate(() => {
    const els = document.querySelectorAll('.msg');
    return els[els.length - 1].textContent;
  });
  console.log('UI reply:', last);
  await page.screenshot({ path: path.join(__dirname, '..', 'data', 'ui-preview.png') });
  await browser.close();
})();
