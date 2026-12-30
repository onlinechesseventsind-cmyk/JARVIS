// JARVIS local server: serves the voice UI and executes commands.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));

const { createTts } = require('./src/tts');
const { Brave } = require('./src/brave');
const { WhatsApp } = require('./src/whatsapp');
const { handle } = require('./src/commands');

const tts = createTts(config);
const brave = new Brave(config);
const whatsapp = new WhatsApp(brave, config);
const ctx = { config, brave, whatsapp, tts };

const PORT = Number(process.env.JARVIS_PORT || config.port || 7777);
const PUBLIC_DIR = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > limit) reject(new Error('too-large')); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return sendJson(res, 200, {
        wakeWord: config.wakeWord || 'jarvis',
        language: config.language || 'en-US',
        port: PORT,
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/status') {
      const [braveUp, tabs] = await Promise.all([
        brave.isEndpointUp(),
        brave.browser && brave.browser.isConnected() ? brave.listTabs().catch(() => []) : Promise.resolve([]),
      ]);
      return sendJson(res, 200, { braveRunning: braveUp, tabs });
    }

    if (req.method === 'POST' && url.pathname === '/api/command') {
      let payload;
      try { payload = JSON.parse(await readBody(req)); } catch { return sendJson(res, 400, { error: 'bad-json' }); }
      const text = String(payload.text || '').slice(0, 1000);
      console.log(`[${new Date().toLocaleTimeString()}] > ${text}`);

      const started = Date.now();
      const result = await handle(text, ctx);
      console.log(`[${new Date().toLocaleTimeString()}] < ${result.reply} (${Date.now() - started} ms)`);

      // Speak first, then answer the UI so the mic stays paused while JARVIS talks.
      if (payload.speak !== false) await tts.speak(result.reply);
      return sendJson(res, 200, { reply: result.reply, stopListening: !!result.stopListening });
    }

    // Static files
    if (req.method === 'GET') {
      let filePath = path.normalize(path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname));
      if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        return fs.createReadStream(filePath).pipe(res);
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) sendJson(res, 500, { error: String(err.message || err) });
    else res.end();
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use - JARVIS is probably already running.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`JARVIS is online at http://localhost:${PORT}`);
});
