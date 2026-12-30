// Brave browser automation over Chrome DevTools Protocol (CDP).
// Brave is launched with its own profile folder so the assistant never touches
// the user's normal Brave session (and WhatsApp Web stays logged in there).
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Brave {
  constructor(config) {
    this.config = config;
    this.port = config.cdpPort || 9222;
    this.bravePath = path.resolve(ROOT, config.bravePath);
    this.profileDir = path.resolve(ROOT, config.braveProfileDir || 'data\\brave-profile');
    this.browser = null;
    this.context = null;
    this.activePage = null;
    this.windowState = 'normal';
    this._connecting = null;
  }

  get endpoint() { return `http://127.0.0.1:${this.port}`; }

  async isEndpointUp() {
    try {
      const res = await fetch(`${this.endpoint}/json/version`, { signal: AbortSignal.timeout(1500) });
      return res.ok;
    } catch { return false; }
  }

  launchBrave() {
    fs.mkdirSync(this.profileDir, { recursive: true });
    const args = [
      `--remote-debugging-port=${this.port}`,
      `--user-data-dir=${this.profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-search-engine-choice-screen',
      '--autoplay-policy=no-user-gesture-required',
      '--start-maximized',
      'about:blank',
    ];
    const proc = spawn(this.bravePath, args, { detached: true, stdio: 'ignore' });
    proc.unref();
  }

  async ensure() {
    if (this.browser && this.browser.isConnected() && this.context) return this.context;
    if (this._connecting) return this._connecting;

    this._connecting = (async () => {
      if (!(await this.isEndpointUp())) {
        this.launchBrave();
        const deadline = Date.now() + 25000;
        while (Date.now() < deadline && !(await this.isEndpointUp())) await sleep(400);
        if (!(await this.isEndpointUp())) throw new Error('brave-not-started');
      }
      let lastErr = null;
      for (let attempt = 0; attempt < 2 && !lastErr; attempt++) {
        try {
          this.browser = await chromium.connectOverCDP(this.endpoint, { timeout: 30000 });
        } catch (e) {
          lastErr = e;
          if (attempt === 0) await sleep(800);
        }
      }
      if (lastErr) throw lastErr;
      this.context = this.browser.contexts()[0];
      if (!this.context) throw new Error('brave-no-context');
      this.browser.on('disconnected', () => {
        this.browser = null; this.context = null; this.activePage = null; this.windowState = 'normal';
      });
      return this.context;
    })();

    try { return await this._connecting; }
    finally { this._connecting = null; }
  }

  // Run an action; if the browser was closed mid-way, reconnect once and retry.
  async run(fn) {
    await this.ensure();
    try { return await fn(this.context); }
    catch (err) {
      if (this.browser && this.browser.isConnected()) throw err;
      await this.ensure();
      return fn(this.context);
    }
  }

  async pages() { return this.context.pages().filter((p) => !p.isClosed()); }

  async getActivePage() {
    const pages = await this.pages();
    if (!pages.length) return this.newPageRaw();
    if (this.activePage && !this.activePage.isClosed()) {
      // If the tracked page is visible, it is the foreground tab.
      const vis = await this.activePage.evaluate(() => document.visibilityState).catch(() => 'hidden');
      if (vis === 'visible') return this.activePage;
    }
    for (const p of pages) {
      const vis = await p.evaluate(() => document.visibilityState).catch(() => 'hidden');
      if (vis === 'visible') { this.activePage = p; return p; }
    }
    // Window minimized: all tabs hidden. Keep the last known tab.
    if (this.activePage && !this.activePage.isClosed()) return this.activePage;
    this.activePage = pages[pages.length - 1];
    return this.activePage;
  }

  async newPageRaw() {
    const page = await this.context.newPage();
    this.activePage = page;
    return page;
  }

  async newTab(url) {
    return this.run(async () => {
      const page = await this.context.newPage();
      this.activePage = page;
      if (url) await this.gotoSafe(page, url);
      await page.bringToFront().catch(() => {});
      return page;
    });
  }

  async gotoSafe(page, url, timeout = 30000) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    } catch (e) {
      // Some pages keep loading; not fatal as long as navigation started.
      if (!/Timeout/i.test(String(e.message))) throw e;
    }
  }

  async openUrl(url, { newTab = false } = {}) {
    if (newTab) return this.newTab(url);
    return this.run(async () => {
      const page = await this.getActivePage();
      await this.gotoSafe(page, url);
      await page.bringToFront().catch(() => {});
      this.activePage = page;
      return page;
    });
  }

  async listTabs() {
    return this.run(async () => {
      const pages = await this.pages();
      return Promise.all(pages.map(async (p) => ({
        title: await p.title().catch(() => ''),
        url: p.url(),
      })));
    });
  }

  async cycleTab(dir = 1) {
    return this.run(async () => {
      const pages = await this.pages();
      if (pages.length < 2) return null;
      const active = await this.getActivePage();
      const idx = pages.indexOf(active);
      const next = pages[(idx + dir + pages.length) % pages.length];
      await next.bringToFront().catch(() => {});
      this.activePage = next;
      return next;
    });
  }

  async closeTab() {
    return this.run(async () => {
      const pages = await this.pages();
      if (!pages.length) return false;
      const active = await this.getActivePage();
      this.activePage = null;
      await active.close();
      if (pages.length > 1) await this.getActivePage().catch(() => {});
      return true;
    });
  }

  // "play first video": play/resume the current YouTube video, or click the top result
  // on the YouTube results page that is currently open.
  async playFirstVideo() {
    return this.run(async () => {
      const page = await this.getActivePage();
      const host = safeHost(page.url());
      if (!/(^|\.)youtube\.com$/i.test(host)) return { ok: false, notYouTube: true };
      await page.bringToFront().catch(() => {});
      if (/\/watch\?/.test(page.url())) {
        // Already on a video page: wait briefly for the player, then play/resume it.
        await page.waitForSelector('video', { timeout: 10000 }).catch(() => {});
        const ok = await page.evaluate(() => {
          const v = document.querySelector('video');
          if (!v) return false;
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
          return true;
        }).catch(() => false);
        return ok ? { ok: true, alreadyOnVideo: true } : { ok: false };
      }
      const first = page.locator('ytd-video-renderer a#video-title, a#video-title').first();
      try {
        await first.waitFor({ state: 'visible', timeout: 8000 });
        await first.click();
        await page.waitForURL(/watch\?v=/, { timeout: 15000 }).catch(() => {});
        // Give the player a moment to appear so follow-up commands (pause / fullscreen) work right away.
        await page.waitForSelector('video', { timeout: 8000 }).catch(() => {});
        await sleep(800);
        return { ok: /\/watch\?/.test(page.url()) };
      } catch { return { ok: false }; }
    });
  }

  // Close a tab by site name or domain: "close youtube", "close gmail tab", "close example.com".
  // Returns the closed tab's title, or null when no open tab matches.
  async closeSiteTab(target) {
    return this.run(async () => {
      const q = target.toLowerCase();
      const siteUrl = (this.config.sites || {})[q];
      let host = '';
      try { if (siteUrl) host = new URL(siteUrl).hostname.replace(/^www\./, ''); } catch {}
      if (!host && /^[a-z0-9-]+(\.[a-z]{2,})$/.test(q)) host = q.replace(/^www\./, '');

      const pages = await this.pages();
      const active = await this.getActivePage().catch(() => null);
      const ordered = active ? [active, ...pages.filter((p) => p !== active)] : pages;

      for (const p of ordered) {
        if (p.isClosed()) continue;
        let url = '';
        try { url = p.url().toLowerCase(); } catch {}
        let title = '';
        try { title = await p.title(); } catch {}
        const matchHost = host && (url.includes('//' + host) || url.includes('.' + host));
        const matchTitle = q.length > 1 && title.toLowerCase().includes(q);
        if (matchHost || matchTitle) {
          if (pages.length < 2) return { lastOne: true, title: title || target }; // never close the last tab
          await p.bringToFront().catch(() => {});
          if (this.activePage === p) this.activePage = null;
          await p.close();
          await this.getActivePage().catch(() => null);
          return { title: title || target };
        }
      }
      return null;
    });
  }

  async closeBrowser() {
    if (this.browser) { try { await this.browser.close(); } catch {} }
    this.browser = null; this.context = null; this.activePage = null;
  }

  async setWindowState(windowState) {
    return this.run(async () => {
      const page = await this.getActivePage();
      const cdp = await this.context.newCDPSession(page);
      try {
        const { windowId } = await cdp.send('Browser.getWindowForTarget');
        if (windowState === 'normal' || windowState === 'maximized') {
          // Leave minimized/fullscreen first so the target state actually applies.
          await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
        }
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState } });
      } finally {
        await cdp.detach().catch(() => {});
      }
      this.windowState = windowState;
      return true;
    });
  }

  async minimize() {
    await this.setWindowState('minimized');
    return true;
  }

  async maximize() {
    await this.setWindowState('maximized');
    return true;
  }

  async browserFullscreen() {
    await this.setWindowState('fullscreen');
    return true;
  }

  // Fullscreen for the <video> playing on the active page (YouTube etc.).
  async videoFullscreen(enable = true) {
    return this.run(async () => {
      const page = await this.getActivePage();
      await page.bringToFront().catch(() => {});
      if (!enable) {
        const exited = await page.evaluate(async () => {
          if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); }
          return !document.fullscreenElement;
        }).catch(() => false);
        if (this.windowState === 'fullscreen') await this.setWindowState('maximized');
        return true;
      }
      // 1) Try the standard API.
      const tried = await page.evaluate(async () => {
        const v = document.querySelector('video');
        if (!v) return 'no-video';
        if (document.fullscreenElement) return 'already';
        try {
          if (v.requestFullscreen) await v.requestFullscreen();
          else if (v.webkitRequestFullscreen) v.webkitRequestFullscreen();
          else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
          else return 'no-api';
          return 'ok';
        } catch (e) { return 'failed'; }
      }).catch(() => 'failed');

      if (tried === 'ok' || tried === 'already') return true;
      if (tried === 'no-video') return false;

      // 2) Fallback: click YouTube's own fullscreen button (a trusted click).
      const btn = page.locator('.ytp-fullscreen-button, button[aria-label*="full screen" i]').first();
      try {
        await btn.click({ timeout: 3000 });
        return true;
      } catch {}
      // 3) Last resort: YouTube's "f" shortcut.
      try { await page.keyboard.press('f'); return true; } catch { return false; }
    });
  }

  async videoControl(action) {
    return this.run(async () => {
      const page = await this.getActivePage();
      return page.evaluate((act) => {
        const v = document.querySelector('video');
        if (!v) return false;
        if (act === 'pause') v.pause();
        else if (act === 'play') { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
        else if (act === 'toggle') { if (v.paused) v.play().catch(() => {}); else v.pause(); }
        return true;
      }, action).catch(() => false);
    });
  }

  // Scroll the active tab. dir: 'down' | 'up' | 'top' | 'bottom'; px = distance for up/down.
  async scroll(dir = 'down', px = 550) {
    return this.run(async () => {
      const page = await this.getActivePage();
      await page.bringToFront().catch(() => {});
      const getY = () => page.evaluate(() => Math.round(window.scrollY)).catch(() => null);
      const isEdge = dir === 'top' || dir === 'bottom';
      const delta = dir === 'up' ? -px : dir === 'down' ? px : 0;
      const before = await getY();

      // 1) Scroll the document itself (instant and predictable — YouTube, Google, most sites).
      await page.evaluate(({ d, edge }) => {
        const root = document.scrollingElement || document.documentElement;
        if (edge === 'top') window.scrollTo(0, 0);
        else if (edge === 'bottom') window.scrollTo(0, Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0));
        else window.scrollBy(0, d);
      }, { d: delta, edge: isEdge ? dir : null }).catch(() => {});
      await sleep(150);
      let after = await getY();
      const moved = () => before !== null && after !== null && Math.abs(after - before) >= 20;

      if (!moved()) {
        // 2) The window itself did not move (inner scroll container, or already at the edge):
        //    try the Home/End key (YouTube), then a real mouse-wheel event over the middle of the page.
        if (isEdge) {
          await page.keyboard.press(dir === 'top' ? 'Home' : 'End').catch(() => {});
          await sleep(200);
          after = await getY();
        }
        if (!moved()) {
          const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight })).catch(() => ({ w: 1280, h: 720 }));
          await page.mouse.move(Math.round(size.w / 2), Math.round(size.h / 2)).catch(() => {});
          await page.mouse.wheel(0, isEdge ? (dir === 'top' ? -100000 : 100000) : delta).catch(() => {});
          await sleep(200);
        }
      }
      return true;
    });
  }

  async searchOnGoogle(query) {
    return this.openUrl('https://www.google.com/search?q=' + encodeURIComponent(query));
  }

  async searchOnYouTube(query, { playFirst = false } = {}) {
    return this.run(async () => {
      let page = await this.getActivePage();
      const onYouTube = /(^|\.)youtube\.com$/i.test(safeHost(page.url()));
      if (!onYouTube) {
        await this.gotoSafe(page, 'https://www.youtube.com');
      }
      // Use YouTube's own search box so the page behaves exactly like a human search.
      const input = page.locator('input#search, input[name="search_query"]').first();
      try {
        await input.waitFor({ state: 'visible', timeout: 10000 });
        await input.click();
        await input.fill(query);
        await input.press('Enter');
        await page.waitForURL(/results\?search_query=/, { timeout: 12000 }).catch(() => {});
      } catch {
        await this.gotoSafe(page, 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query));
      }
      await page.bringToFront().catch(() => {});
      this.activePage = page;

      if (playFirst) {
        const first = page.locator('ytd-video-renderer a#video-title, a#video-title').first();
        await first.waitFor({ state: 'visible', timeout: 15000 });
        await first.click();
        await page.waitForURL(/watch\?v=/, { timeout: 15000 }).catch(() => {});
        await sleep(1500);
      }
      this.activePage = page;
      return page;
    });
  }
}

function safeHost(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

module.exports = { Brave };
