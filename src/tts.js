// Text-to-speech using Windows built-in SAPI voices via PowerShell (free, offline).
const { spawn } = require('child_process');
const path = require('path');

const TTS_SCRIPT = path.join(__dirname, '..', 'scripts', 'tts.ps1');

function createTts(config) {
  const voice = config.tts?.voice || 'Microsoft David Desktop';
  const rate = config.tts?.rate ?? 1;
  const volume = config.tts?.volume ?? 100;
  let queue = Promise.resolve();

  function speakNow(text, timeoutMs = 30000) {
    return new Promise((resolve) => {
      if (process.env.JARVIS_NO_TTS === '1' || !text) return resolve();
      const b64 = Buffer.from(String(text), 'utf8').toString('base64');
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };

      let proc;
      try {
        proc = spawn('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
          '-File', TTS_SCRIPT,
          '-TextB64', b64,
          '-Voice', voice,
          '-Rate', String(rate),
          '-Volume', String(volume),
        ], { windowsHide: true, stdio: 'ignore' });
      } catch (e) {
        return finish();
      }

      const timer = setTimeout(() => { try { proc.kill(); } catch {} finish(); }, timeoutMs);
      proc.on('exit', () => { clearTimeout(timer); finish(); });
      proc.on('error', () => { clearTimeout(timer); finish(); });
    });
  }

  // Utterances play one at a time, in order.
  function speak(text) {
    queue = queue.then(() => speakNow(text));
    return queue;
  }

  return { speak };
}

module.exports = { createTts };
