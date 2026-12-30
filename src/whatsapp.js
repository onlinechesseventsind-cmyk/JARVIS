// WhatsApp Web automation (runs in the assistant's Brave profile).
// The user scans the QR code once in that Brave window; the session is remembered.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const WA_URL = 'https://web.whatsapp.com/';

const SEARCH_SELECTORS = [
  '#side div[contenteditable="true"][data-tab="3"]',
  '#side div[contenteditable="true"][role="textbox"]',
  'div[aria-label="Search input textbox"]',
  'div[title="Search input textbox"]',
  '#side input[title="Search input textbox"]',
];

const MESSAGE_SELECTORS = [
  'footer div[contenteditable="true"][data-tab="10"]',
  'footer div[contenteditable="true"][role="textbox"]',
  'footer div[contenteditable="true"]',
  'div[aria-label="Type a message"]',
];

async function findFirst(page, selectors, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const sel of selectors) {
      const loc = page.locator(sel).first();
      try {
        if (await loc.isVisible({ timeout: 150 })) return loc;
      } catch { /* try next */ }
    }
    await sleep(250);
  }
  return null;
}

class WhatsApp {
  constructor(brave, config) {
    this.brave = brave;
    this.config = config;
  }

  async ensureTab() {
    return this.brave.run(async (context) => {
      const pages = await this.brave.pages();
      let page = pages.find((p) => p.url().includes('web.whatsapp.com'));
      if (!page) {
        page = await context.newPage();
        await this.brave.gotoSafe(page, WA_URL);
      } else if (!page.url().includes('web.whatsapp.com')) {
        await this.brave.gotoSafe(page, WA_URL);
      }
      await page.bringToFront().catch(() => {});
      this.brave.activePage = page;
      return page;
    });
  }

  // Wait until WhatsApp Web is either logged in or showing the QR screen.
  async waitForReady(page, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const state = await page.evaluate(() => {
        const q = (s) => !!document.querySelector(s);
        const loggedIn = q('#pane-side') || q('div[aria-label="Chat list"]') ||
          q('#side div[contenteditable="true"]');
        const qr = q('div[data-ref]') || q('canvas[aria-label]') || q('[data-testid="qrcode"]') ||
          /scan the qr|link a device|log in to whatsapp/i.test(document.body ? document.body.innerText.slice(0, 4000) : '');
        return { loggedIn, qr };
      }).catch(() => ({ loggedIn: false, qr: false }));
      if (state.loggedIn) return 'logged-in';
      if (state.qr) return 'qr';
      await sleep(400);
    }
    return 'timeout';
  }

  async sendToPhone(page, digits, message) {
    await this.brave.gotoSafe(page, `https://web.whatsapp.com/send?phone=${digits}`);
    const box = await findFirst(page, MESSAGE_SELECTORS, 20000);
    if (!box) return { ok: false, reason: 'no-chat' };
    await box.click();
    await page.keyboard.type(message, { delay: 12 });
    await page.keyboard.press('Enter');
    await sleep(1500);
    return { ok: true };
  }

  async sendToName(page, name, message) {
    const search = await findFirst(page, SEARCH_SELECTORS, 15000);
    if (!search) return { ok: false, reason: 'no-search' };

    await search.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(name, { delay: 35 });
    await sleep(1800);

    // Find the best matching chat title in the chat list.
    const pick = await page.evaluate((nm) => {
      const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const target = norm(nm);
      const pane = document.querySelector('#pane-side');
      if (!pane) return null;
      const spans = Array.from(pane.querySelectorAll('span[title]'));
      const candidates = spans
        .map((el, i) => ({ i, title: norm(el.getAttribute('title')) }))
        .filter((c) => c.title && c.title.length < 120);
      const exact = candidates.find((c) => c.title === target);
      const starts = candidates.find((c) => c.title.startsWith(target));
      const contains = candidates.find((c) => c.title.includes(target));
      const hit = exact || starts || contains;
      return hit ? { index: hit.i, title: hit.title } : null;
    }, name).catch(() => null);

    if (!pick) return { ok: false, reason: 'not-found' };

    try {
      await page.locator('#pane-side span[title]').nth(pick.index).click({ timeout: 5000 });
    } catch {
      return { ok: false, reason: 'not-found' };
    }

    const box = await findFirst(page, MESSAGE_SELECTORS, 12000);
    if (!box) return { ok: false, reason: 'no-chat' };

    await box.click();
    await page.keyboard.type(message, { delay: 12 });
    await page.keyboard.press('Enter');
    await sleep(1500);

    const verified = await page.evaluate((msg) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const want = norm(msg);
      const bubbles = Array.from(document.querySelectorAll('#main div.message-out .selectable-text, #main div.message-out span'));
      return bubbles.some((b) => norm(b.textContent).includes(want));
    }, message).catch(() => false);

    await page.keyboard.press('Escape').catch(() => {});
    return { ok: true, verified, title: pick.title };
  }

  normalizedContacts() {
    const out = {};
    for (const [k, v] of Object.entries(this.config.contacts || {})) {
      if (k.startsWith('_') || !v) continue;
      out[k.toLowerCase().trim()] = String(v).replace(/[^\d]/g, '');
    }
    return out;
  }

  // Returns { ok, reason?, title?, verified? }
  // reasons: not-logged-in | not-found | no-chat | no-search | error
  async send({ name, message }) {
    const cleanName = (name || '').trim();
    const digits = this.normalizedContacts()[cleanName.toLowerCase()];
    try {
      const page = await this.ensureTab();
      const ready = await this.waitForReady(page, 20000);
      if (ready === 'qr') return { ok: false, reason: 'not-logged-in' };
      if (ready !== 'logged-in') return { ok: false, reason: 'timeout' };

      if (digits) return await this.sendToPhone(page, digits, message);
      if (!cleanName) return { ok: false, reason: 'no-name' };
      // Try the full name, then progressively drop leading words ("my friend rahul" → "friend rahul" → "rahul").
      const attempts = [cleanName];
      let words = cleanName.split(/\s+/);
      while (words.length > 1) { words = words.slice(1); attempts.push(words.join(' ')); }
      let last = { ok: false, reason: 'not-found' };
      for (const attempt of attempts) {
        last = await this.sendToName(page, attempt, message);
        if (last.ok || last.reason !== 'not-found') break;
      }
      return last;
    } catch (e) {
      return { ok: false, reason: 'error', error: String(e.message || e) };
    }
  }
}

module.exports = { WhatsApp, WA_URL };
