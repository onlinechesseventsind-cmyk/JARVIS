// Command understanding + execution for JARVIS (rule-based, no paid AI APIs).
const { launch, lockPc, volumeKey } = require('./system');

const GREETINGS = [
  'Hello sir, how may I help you today?',
  'Hello sir. How may I help you?',
  'At your service, sir. How may I help you today?',
  'Hello sir, JARVIS online. What can I do for you?',
];

function clean(text) {
  return String(text || '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '')
    .trim();
}

function low(text) {
  return clean(text).toLowerCase();
}

function stripEdges(s) {
  return s.replace(/^(?:the|my|a|an)\s+/, '').replace(/\s+(?:please|for me|now)$/, '').trim();
}

// ---------- PARSER (no side effects) ----------
function parse(rawText, config) {
  const orig = clean(rawText);
  const t = low(rawText);
  if (!t) return null;
  const sites = (config && config.sites) || {};

  // --- small talk / assistant info ---
  if (/\b(how are you|how r u|how's it going|how are things|what's up|how are you doing)\b/.test(t) && t.split(' ').length <= 8) {
    return { type: 'smalltalk', reply: 'I am functioning at full capacity, sir. How may I help you today?' };
  }
  if (/^(?:thanks|thank you|thankyou|thx|thank you so much)\b/.test(t)) {
    return { type: 'smalltalk', reply: "You're welcome, sir. Always at your service." };
  }
  if (/\b(who are you|what is your name|what's your name|introduce yourself)\b/.test(t)) {
    return { type: 'smalltalk', reply: 'I am JARVIS, your personal assistant, sir. I control Brave, search the web and YouTube, send WhatsApp messages, manage tabs and windows, and more.' };
  }
  if (/\b(what can you do|what all can you do|what are your (features|commands)|show (me )?(your )?commands|help me|how can you help)\b/.test(t)) {
    return {
      type: 'smalltalk',
      reply: 'I can open apps and websites in Brave, search Google and YouTube, play videos, add, switch and close tabs, minimize or fullscreen the browser, fullscreen a playing video, send WhatsApp messages to a contact, adjust volume, tell the time and date, and lock your computer, sir. Say Jarvis followed by a command.',
    };
  }
  if (/^(?:stop listening|stop|sleep|goodbye|bye|bye bye|exit|quit|shut down|shutdown|turn off listening|that's all|nothing)$/.test(t)) {
    return { type: 'stop', reply: 'Going to sleep, sir. Call me when you need me.' };
  }
  if (/\b(what('s| is)? the time|what time is it|tell me the time|current time|time now)\b/.test(t)) {
    return { type: 'time' };
  }
  if (/\b(what('s| is)? (the |today's )?date|what day is (it|today)|today's date|tell me today's date)\b/.test(t)) {
    return { type: 'date' };
  }
  if (/\b(lock (the )?(computer|pc|screen|laptop|system|windows)|lock it|lock my (computer|pc|screen|laptop))\b/.test(t)) {
    return { type: 'lock' };
  }
  if (/^(?:lower|decrease|reduce|down)\b.*\bvolume\b|^volume down$|^quieter$|^turn (it |the volume )?down$/.test(t)) {
    return { type: 'volume', action: 'down' };
  }
  if (/^(?:increase|raise|up|higher)\b.*\bvolume\b|^volume up$|^louder$|^turn (it |the volume )?up$/.test(t)) {
    return { type: 'volume', action: 'up' };
  }
  if (/^(?:mute|unmute)(?: (the )?(volume|sound|audio|it))?$/.test(t)) {
    return { type: 'volume', action: 'mute' };
  }

  // --- page scrolling: "scroll down", "scroll little bit", "scroll to top", "page down" ---
  if (/\bscroll\b/.test(t) || /^(?:page|move)\s+(?:up|down)$/.test(t) || /^(?:go\s+)?(?:up|down)$/.test(t)) {
    const dir = /\b(top|start|beginning)\b/.test(t) ? 'top'
      : /\b(bottom|end)\b/.test(t) ? 'bottom'
      : /\bup\b/.test(t) ? 'up' : 'down';
    const px = dir === 'top' || dir === 'bottom' ? 0
      : /\b(little|bit|slightly|small|slight|some|touch|slowly)\b/.test(t) ? 280
      : /\b(full|whole|page|big|lot|much|fast|far)\b/.test(t) ? 800
      : 550;
    return { type: 'scroll', dir, px };
  }

  // --- WhatsApp message (checked before generic send/search/open) ---
  const wa = parseWhatsApp(orig);
  if (wa) return wa;

  // --- browser window / tab / video controls ---
  if (/^(?:close|quit|exit|shut down|shutdown)\s+(?:the\s+)?(?:brave|browser|brave browser|automation browser)(?:\s+(?:window|browser))?$/.test(t)) {
    return { type: 'closeBrowser' };
  }
  if (/^(?:minimize|minimise)\b/.test(t) && !/\b(video|youtube|whatsapp|message)\b/.test(t)) {
    return { type: 'minimize' };
  }
  if (/^(?:maximize|maximise|unminimize|restore)\b/.test(t)) {
    return { type: 'maximize' };
  }
  if (/^(?:exit|leave|stop|come out of|turn off|close)\s+(?:the\s+)?full\s?screen$/.test(t) || /^exit fullscreen video$/.test(t)) {
    return { type: 'videoFullscreen', enable: false };
  }
  if (/\bfull\s?screen\b/.test(t)) {
    if (/\b(browser|brave|window|chrome)\b/.test(t)) return { type: 'browserFullscreen' };
    return { type: 'videoFullscreen', enable: true };
  }
  if (/^(?:pause|stop)\s+(?:the\s+)?(?:video|movie|playback|song|it|music)$/.test(t) || t === 'pause') {
    return { type: 'videoControl', action: 'pause' };
  }
  if (/^(?:resume|unpause|continue)(?:\s+(?:the\s+)?(?:video|movie|playback|song|it|music))?$/.test(t) || /^play (?:the )?(?:video|movie)$/.test(t)) {
    return { type: 'videoControl', action: 'play' };
  }
  if (/^(?:close|remove|kill|shut)\s+(?:this|the|current|this current)?\s*tab$/.test(t)) {
    return { type: 'closeTab' };
  }
  // "close youtube" / "close the gmail tab" / "close chatgpt tab"
  const closeSite = t.match(/^(?:close|kill|remove|shut)\s+(?:the\s+)?(.+?)(?:\s+tab)?$/);
  if (closeSite) {
    const target = closeSite[1].trim();
    if (sites[target] || /^[a-z0-9-]+(\.[a-z]{2,})$/.test(target)) {
      return { type: 'closeSite', target };
    }
  }
  if (/^(?:go to |switch to |open )?(?:the )?next tab$/.test(t) || /^(?:switch|change) tabs?$/.test(t)) {
    return { type: 'cycleTab', dir: 1 };
  }
  if (/^(?:go to |switch to |open )?(?:the )?(?:previous|last|prev) tab$/.test(t)) {
    return { type: 'cycleTab', dir: -1 };
  }
  const newTabThen = t.match(/^(?:add|open|create|make)\s+(?:a\s+|me\s+a\s+)?(?:new\s+)?tab\s+(?:and|then)\s+(.+)$/);
  if (newTabThen) return { type: 'newTab', then: orig.slice(orig.toLowerCase().indexOf(newTabThen[1])) };
  if (/^(?:add|open|create|make)\s+(?:a\s+|me\s+a\s+)?(?:new\s+)?tab(?:\s+(?:please|in brave|in the browser|in browser|now))*$/.test(t) || t === 'new tab') {
    return { type: 'newTab' };
  }

  // --- "play first video" = play the top result of the YouTube results currently on screen ---
  if (/^(?:play|open|watch|start)\s+(?:the\s+)?(?:first|1st|top|number one)\s+(?:video|one|result|song|match)(?:\s+(?:on|in|from)\s+youtube)?$/.test(t) ||
      /^(?:play|open|watch)\s+(?:the\s+)?(?:first|1st|top)\s+(?:video|one|result|song|match)\s+(?:of|from)\s+(?:the\s+)?(?:list|results?|search)$/.test(t)) {
    return { type: 'playFirst' };
  }

  // --- YouTube search / play ---
  if (/\byoutube\b/.test(t)) {
    let rest = ' ' + t + ' ';
    rest = rest.replace(/\b(?:on|in|from)\s+youtube\b/g, ' ');
    rest = rest.replace(/\byoutube\b/g, ' ');
    rest = rest.replace(/^\s+(?:please\s+)?(?:open|go to|launch)?\s*(?:and|then)?\s*/i, '');
    rest = rest.replace(/\s+/g, ' ').trim();
    const m = rest.match(/^(?:search(?:\s+for)?|find|look up|play|watch)\s+(.+)$/);
    if (m && m[1].trim()) {
      const q = m[1].replace(/\s+(?:and|then)\s+play(?: it)?$/, '').trim();
      return { type: 'youtubeSearch', query: q, play: /^(?:play|watch)\b/.test(rest) || /\bplay (?:it|the video|first video)\b/.test(t) };
    }
  }

  // --- generic media play ---
  let m = t.match(/^(?:play|watch)\s+(.+)$/);
  if (m && !/^(?:the )?(?:video|movie)$/.test(m[1])) {
    return { type: 'youtubeSearch', query: m[1].trim(), play: true };
  }

  // --- generic web search ---
  m = t.match(/^(?:search(?:\s+for)?|google|look up|find)\s+(?:on google\s+)?(?:for\s+)?(.+)$/);
  if (m && m[1].trim()) {
    let q = m[1].replace(/\s+(?:in|on|with)\s+(?:brave|browser|chrome)(?:\s+browser)?$/, '').trim();
    return { type: 'googleSearch', query: q };
  }

  // --- open / launch / go to ---
  m = orig.match(/^(?:open|launch|start|go to|goto|take me to|show me)\s+(.+)$/i);
  if (m) {
    let target = m[1].trim();
    let newTab = false;
    if (/\s+in\s+(?:a\s+)?new\s+tab$/i.test(target)) { newTab = true; target = target.replace(/\s+in\s+(?:a\s+)?new\s+tab$/i, '').trim(); }
    // strip browser suffix: "in brave", "in brave browser", "in the browser", "on chrome"
    target = target.replace(/\s+(?:in|on|with|using)\s+(?:the\s+)?(?:brave(?:\s+browser)?|browser|chrome(?:\s+browser)?)$/i, '').trim();
    target = target.replace(/\s+(?:website|web site|app|application)$/i, '').trim();
    const key = stripEdges(target.toLowerCase());
    if (!key) return null;
    if (key === 'new tab' || key === 'tab') return { type: 'newTab' };
    if (key === 'brave' || key === 'brave browser' || key === 'jarvis browser') return { type: 'openApp', key: 'brave' };
    if (key === 'chrome' || key === 'google chrome') return { type: 'openApp', key: 'chrome' };
    // "open gmail and search for unread" → open gmail, then run the rest
    const chain = target.match(/^(.+?)\s+and\s+(?:then\s+)?(search|play|find|look up|show|open)\b/i);
    if (chain && !/\s/.test(chain[1].trim())) {
      const rest = target.slice(chain[0].length - chain[2].length);
      if (parse(rest, config) || /^show\b/i.test(chain[2])) {
        const sub = /^show\b/i.test(chain[2]) ? 'search ' + rest.replace(/^show\s+/i, '') : rest;
        return { type: 'open', target: stripEdges(chain[1].trim().toLowerCase()), newTab, then: sub };
      }
    }
    return { type: 'open', target: key, newTab };
  }

  // --- greeting ---
  if (/^(?:hello|hi+|hey+|helo+|hai|yo|namaste|good (?:morning|afternoon|evening))\b/.test(t) && t.split(' ').length <= 4) {
    return { type: 'smalltalk', reply: GREETINGS[Math.floor(Math.random() * GREETINGS.length)] };
  }

  return null;
}

function parseWhatsApp(orig) {
  const stripTail = (s) => s.replace(/\s+(?:on|via|through|using|in)\s+whats\s?app$/i, '').replace(/\s+on whats\s?app$/i, '').trim();
  const stripLeadThat = (s) => s.replace(/^(?:that|saying|which says)\s+/i, '').trim();
  const mk = (name, msg) => {
    name = stripEdges(name.replace(/^(?:my\s+)?contact\s+/i, '').trim());
    msg = stripLeadThat(stripTail(msg));
    if (!name || !msg) return null;
    return { type: 'whatsapp', name, message: msg };
  };
  let m;

  // "send a whatsapp message to mom saying I'll be late"
  // "send a message to mom: hello" / "send message to mom - hello"
  m = orig.match(/\b(?:send|text|message|whatsapp|drop)\s+(?:a\s+|an\s+)?(?:quick\s+)?(?:whats\s?app\s+)?(?:message\s+)?to\s+(.+?)\s+(?:saying|that says|with the message|with message|message)\s+(.+)$/i);
  if (m) return mk(m[1], m[2]);

  m = orig.match(/\b(?:send|text|message|whatsapp|drop)\s+(?:a\s+|an\s+)?(?:quick\s+)?(?:whats\s?app\s+)?(?:message\s+)?to\s+([^:]+?)\s*[:\-]\s*(.+)$/i);
  if (m) return mk(m[1], m[2]);

  // "send I am coming to mom on whatsapp"
  m = orig.match(/\bsend\s+(.+?)\s+to\s+(.+?)\s+(?:on|via|through|using|in)\s+whats\s?app\b/i);
  if (m) return mk(m[2], m[1]);

  // "whatsapp mom saying I'll be late"
  m = orig.match(/\bwhats\s?app\s+(.+?)\s+(?:saying|that|to say|:)\s*(.+)$/i);
  if (m) return mk(m[1], m[2]);

  // "message mom saying hello" / "text mom that I am coming"
  m = orig.match(/\b(?:message|text)\s+(.+?)\s+(?:saying|that|:)\s*(.+)$/i);
  if (m) return mk(m[1], m[2]);

  // "send mom saying I'll be late" (only when 'saying' present)
  m = orig.match(/\bsend\s+(.+?)\s+(?:saying|that says)\s+(.+)$/i);
  if (m) return mk(m[1], m[2]);

  return null;
}

// ---------- EXECUTION ----------
function timeReply() {
  return 'It is ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) + ', sir.';
}
function dateReply() {
  return 'Today is ' + new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + ', sir.';
}
function titleCase(s) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

async function openTarget(intent, ctx) {
  const { target, newTab } = intent;
  const sites = ctx.config.sites || {};
  const apps = ctx.config.apps || {};

  if (apps[target]) {
    if (apps[target] === '__BRAVE__') { await ctx.brave.ensure(); return 'Opening Brave, sir.'; }
    if (target === 'chrome') { await launch(`"${ctx.config.chromePath}"`); return 'Opening Chrome, sir.'; }
    const ok = await launch(apps[target]);
    return ok ? `Opening ${titleCase(target)}, sir.` : `I could not open ${target}, sir.`;
  }
  if (target === 'chrome') { await launch(`"${ctx.config.chromePath}"`); return 'Opening Chrome, sir.'; }
  if (sites[target]) {
    await ctx.brave.openUrl(sites[target], { newTab });
    ctx.lastSite = target;
    return `Opening ${titleCase(target)} in Brave${newTab ? ' in a new tab' : ''}, sir.`;
  }
  if (/^[a-z0-9-]+(\.[a-z]{2,})(\/\S*)?$/i.test(target)) {
    const url = /^https?:\/\//.test(target) ? target : 'https://' + target;
    await ctx.brave.openUrl(url, { newTab });
    return `Opening ${target}, sir.`;
  }
  // Unknown single word/phrase: try "<name>.com" first, then fall back to Google.
  const guess = 'https://' + target.replace(/\s+/g, '') + '.com';
  try {
    const page = await ctx.brave.openUrl(guess, { newTab });
    const title = await page.title().catch(() => '');
    const url = page.url();
    if (url.startsWith(guess) && title && !/^(?:chrome|brave|about:)/i.test(url)) {
      return `Opening ${titleCase(target)}, sir.`;
    }
  } catch { /* fall through to search */ }
  await ctx.brave.searchOnGoogle(target);
  return `I did not find ${target} directly, so I searched Google for it, sir.`;
}

async function execute(intent, ctx) {
  switch (intent.type) {
    case 'smalltalk':
      return { reply: intent.reply };
    case 'stop':
      return { reply: intent.reply, stopListening: true };
    case 'time':
      return { reply: timeReply() };
    case 'date':
      return { reply: dateReply() };
    case 'lock':
      await lockPc();
      return { reply: 'Locking your computer, sir.' };
    case 'volume': {
      await volumeKey(intent.action);
      const word = intent.action === 'mute' ? 'Toggling mute' : `Turning volume ${intent.action}`;
      return { reply: `${word}, sir.` };
    }

    case 'scroll': {
      const ok = await ctx.brave.scroll(intent.dir, intent.px);
      if (!ok) return { reply: 'I could not scroll the page, sir.' };
      const text = { down: 'Scrolling down', up: 'Scrolling up', top: 'Scrolling to the top', bottom: 'Scrolling to the bottom' }[intent.dir] || 'Scrolling down';
      return { reply: text + ', sir.' };
    }
    case 'newTab': {
      await ctx.brave.newTab();
      if (intent.then) {
        const sub = await handle(intent.then, ctx);
        return { reply: 'Opening a new tab. ' + sub.reply };
      }
      return { reply: 'Opening a new tab in Brave, sir.' };
    }
    case 'closeTab': {
      const ok = await ctx.brave.closeTab();
      return { reply: ok ? 'Closed the tab, sir.' : 'There is no tab to close, sir.' };
    }
    case 'closeSite': {
      const res = await ctx.brave.closeSiteTab(intent.target);
      if (!res) return { reply: `I could not find an open ${intent.target} tab, sir.` };
      if (res.lastOne) return { reply: `That is the only tab open, sir, so I left it alone. Say "close browser" to close the whole window.` };
      return { reply: `Closed the ${intent.target} tab, sir.` };
    }
    case 'cycleTab': {
      const page = await ctx.brave.cycleTab(intent.dir);
      if (!page) return { reply: 'There is only one tab open, sir.' };
      const title = (await page.title().catch(() => '')) || 'the next tab';
      return { reply: `Switched to ${title}, sir.` };
    }
    case 'closeBrowser':
      await ctx.brave.closeBrowser();
      return { reply: 'Closed the Brave window, sir.' };
    case 'minimize':
      await ctx.brave.minimize();
      return { reply: 'Minimizing the browser, sir.' };
    case 'maximize':
      await ctx.brave.maximize();
      return { reply: 'Maximizing the browser, sir.' };
    case 'browserFullscreen':
      await ctx.brave.browserFullscreen();
      return { reply: 'Putting the browser in full screen, sir.' };
    case 'videoFullscreen': {
      if (intent.enable) {
        const ok = await ctx.brave.videoFullscreen(true);
        if (ok) return { reply: 'Playing the video in full screen, sir.' };
        await ctx.brave.browserFullscreen();
        return { reply: 'I could not find a video, so I put the browser in full screen, sir.' };
      }
      await ctx.brave.videoFullscreen(false);
      return { reply: 'Exiting full screen, sir.' };
    }
    case 'videoControl': {
      const ok = await ctx.brave.videoControl(intent.action);
      if (!ok) return { reply: 'I could not find a video on the current tab, sir.' };
      return { reply: intent.action === 'pause' ? 'Paused the video, sir.' : 'Resuming the video, sir.' };
    }

    case 'playFirst': {
      const res = await ctx.brave.playFirstVideo();
      if (res.ok) {
        return { reply: res.alreadyOnVideo ? 'Resuming the video, sir.' : 'Playing the first video, sir.' };
      }
      if (ctx.lastYouTubeQuery) {
        const q = ctx.lastYouTubeQuery;
        const work = ctx.brave.searchOnYouTube(q, { playFirst: true }).then(() => null).catch((e) => e);
        const result = await Promise.race([work, new Promise((r) => setTimeout(() => r('pending'), 12000))]);
        if (result instanceof Error) return { reply: `I could not reach YouTube, sir. ${result.message}` };
        return { reply: `Playing the first result for ${q}, sir.` };
      }
      return { reply: 'There are no YouTube search results open, sir. Search for something on YouTube first.' };
    }
    case 'youtubeSearch': {
      ctx.lastSite = 'youtube';
      ctx.lastYouTubeQuery = intent.query;
      const msg = intent.play ? `Playing ${intent.query} on YouTube, sir.` : `Searching YouTube for ${intent.query}, sir.`;
      // Fire the browser work first so the reply is spoken immediately.
      const work = ctx.brave.searchOnYouTube(intent.query, { playFirst: intent.play })
        .then(() => null)
        .catch((e) => e);
      const result = await Promise.race([work, new Promise((r) => setTimeout(() => r('pending'), 12000))]);
      if (result instanceof Error) {
        return { reply: `I could not reach YouTube, sir. ${result.message}` };
      }
      return { reply: msg };
    }
    case 'googleSearch': {
      const work = ctx.brave.searchOnGoogle(intent.query).then(() => null).catch((e) => e);
      const result = await Promise.race([work, new Promise((r) => setTimeout(() => r('pending'), 10000))]);
      if (result instanceof Error) return { reply: `I could not search Google, sir. ${result.message}` };
      return { reply: `Searching Google for ${intent.query}, sir.` };
    }
    case 'open': {
      const reply = await openTarget(intent, ctx);
      if (intent.then) {
        const sub = await handle(intent.then, ctx);
        return { reply: reply + ' ' + sub.reply, stopListening: sub.stopListening };
      }
      return { reply };
    }

    case 'whatsapp': {
      const res = await ctx.whatsapp.send({ name: intent.name, message: intent.message });
      if (res.ok) {
        return { reply: `Sent the WhatsApp message to ${intent.name}, sir.` };
      }
      switch (res.reason) {
        case 'not-logged-in':
          return { reply: 'WhatsApp Web is not logged in yet, sir. Please scan the QR code in the Brave window with your phone, then ask me again.' };
        case 'not-found':
          return { reply: `I could not find a WhatsApp contact named ${intent.name}, sir.` };
        case 'no-chat':
          return { reply: `I could not open the chat with ${intent.name}, sir. Please check that contact exists in WhatsApp.` };
        case 'timeout':
          return { reply: 'WhatsApp Web is taking too long to load, sir. Please try again.' };
        default:
          return { reply: `Something went wrong while sending the WhatsApp message, sir.` };
      }
    }
    default:
      return { reply: "I'm sorry sir, I didn't understand that." };
  }
}

const FALLBACK = "I'm sorry sir, I didn't understand that. Say 'what can you do' to hear my commands.";

async function handle(rawText, ctx) {
  const text = clean(rawText);
  if (!text) return { reply: "I didn't catch that, sir." };
  let intent = parse(text, ctx.config);

  // Chained commands: "open youtube then search for lofi", "open brave and then ..."
  if (!intent) {
    const parts = text.split(/\s*(?:,\s*)?(?:\band then\b|\bthen\b|;)\s*/i).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      const intents = parts.map((p) => parse(p, ctx.config));
      if (intents.every(Boolean)) {
        const replies = [];
        let stopListening = false;
        for (const i of intents) {
          const r = await execute(i, ctx);
          replies.push(r.reply);
          if (r.stopListening) stopListening = true;
        }
        return { reply: replies.join(' '), stopListening };
      }
    }
    return { reply: FALLBACK };
  }

  try {
    return await execute(intent, ctx);
  } catch (err) {
    const msg = String(err && err.message || err);
    if (msg === 'brave-not-started') {
      return { reply: "I couldn't start Brave, sir. Please check the Brave path in config dot json." };
    }
    return { reply: `Sorry sir, something went wrong: ${msg}` };
  }
}

module.exports = { parse, handle, clean };
