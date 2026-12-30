// End-to-end browser test on an isolated test profile / CDP port (does not touch the user's JARVIS window).
// Usage: node tests/test-browser.js
const config = JSON.parse(JSON.stringify(require('../config.json')));
config.cdpPort = 9333;
config.braveProfileDir = 'data\\test-profile';
const { Brave } = require('../src/brave');
const { WhatsApp } = require('../src/whatsapp');
const { handle } = require('../src/commands');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const brave = new Brave(config);
  const ctx = { config, brave, whatsapp: new WhatsApp(brave, config), tts: { speak: async () => {} } };
  const say = async (text) => { const r = await handle(text, ctx); console.log(`> ${text}\n  < ${r.reply}`); return r; };
  const state = async (label) => {
    const p = await brave.getActivePage();
    const s = await p.evaluate(() => {
      const v = document.querySelector('video');
      return { y: Math.round(window.scrollY), url: location.href.slice(0, 70), video: !!v, paused: v ? v.paused : null, t: v ? Math.round(v.currentTime) : null };
    }).catch((e) => ({ err: e.message }));
    console.log(`  [${label}] ${JSON.stringify(s)}`);
    return s;
  };
  let failures = 0;
  const expect = (cond, msg) => { console.log(`  ${cond ? 'PASS' : 'FAIL'} - ${msg}`); if (!cond) failures++; };
  // Poll until the page has a <video> that is actually playing (fresh profiles can load YouTube slowly).
  const waitPlaying = async (timeoutMs = 25000) => {
    const p = await brave.getActivePage();
    const deadline = Date.now() + timeoutMs;
    let last = null;
    while (Date.now() < deadline) {
      last = await p.evaluate(() => {
        const v = document.querySelector('video');
        return { url: location.href.slice(0, 70), video: !!v, paused: v ? v.paused : null, t: v ? Math.round(v.currentTime) : null };
      }).catch((e) => ({ err: e.message }));
      if (last.video && last.paused === false) break;
      await sleep(700);
    }
    console.log(`  [waitPlaying] ${JSON.stringify(last)}`);
    return last;
  };

  try {
    console.log('Opening YouTube results...');
    await brave.openUrl('https://www.youtube.com/results?search_query=lofi+songs');
    await sleep(2500);
    let s = await state('start');
    expect(s.y === 0, 'starts at top');

    await say('scroll little bit'); await sleep(700); s = await state('little bit');
    expect(s.y > 100 && s.y < 450, 'scroll little bit (~280px)');

    await say('scroll down'); await sleep(700); s = await state('down');
    expect(s.y > 600, 'scroll down (+550px)');

    await say('scroll up'); await sleep(700); s = await state('up');
    expect(s.y < 350, 'scroll up (-550px)');

    await say('scroll down a lot'); await sleep(700); s = await state('down a lot');
    expect(s.y > 800, 'scroll down a lot (+800px)');

    await say('scroll to top'); await sleep(1200); s = await state('top');
    expect(s.y === 0, 'scroll to top');

    await say('scroll to bottom'); await sleep(1400); s = await state('bottom');
    expect(s.y > 800, 'scroll to bottom');

    await say('scroll to top'); await sleep(1200);

    console.log('Playing first video...');
    await say('play first video');
    const ps = await waitPlaying();
    expect(ps.url && ps.url.includes('watch?v=') && ps.video && ps.paused === false, 'first result opened and playing');

    await say('pause the video'); await sleep(500); s = await state('paused');
    expect(s.paused === true, 'pause works');
    await say('resume'); await sleep(900); s = await state('resumed');
    expect(s.paused === false, 'resume works');

    console.log('Playing first video while already on a video...');
    await say('play first video'); await sleep(600);

    await say('make the video full screen'); await sleep(900); s = await state('fullscreen');
    expect(s.fullscreen === true, 'video fullscreen');
    await say('exit full screen'); await sleep(600); s = await state('exit fs');
    expect(s.fullscreen === false, 'exit fullscreen');
  } catch (e) {
    console.error('TEST ERROR', e); failures++;
  } finally {
    try { await brave.closeBrowser(); } catch {}
    console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASSED');
    process.exit(failures ? 1 : 0);
  }
})();
