// Windows system helpers: launch apps, lock PC, volume keys.
const { spawn } = require('child_process');

function runPowerShell(script, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    let proc;
    try {
      proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true, stdio: 'ignore',
      });
    } catch { return resolve(false); }
    const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(false); }, timeoutMs);
    proc.on('exit', (code) => { clearTimeout(timer); resolve(code === 0); });
    proc.on('error', () => { clearTimeout(timer); resolve(false); });
  });
}

// Launch something Windows can resolve via PATH / App Paths / protocol handlers.
function launch(target) {
  return new Promise((resolve) => {
    try {
      const proc = spawn('cmd.exe', ['/c', 'start', '', target], {
        windowsHide: true, stdio: 'ignore', detached: true,
      });
      proc.on('error', () => resolve(false));
      proc.on('spawn', () => { proc.unref(); resolve(true); });
    } catch { resolve(false); }
  });
}

function lockPc() {
  return new Promise((resolve) => {
    try {
      const proc = spawn('rundll32.exe', ['user32.dll,LockWorkStation'], {
        windowsHide: true, stdio: 'ignore', detached: true,
      });
      proc.on('error', () => resolve(false));
      proc.on('spawn', () => { proc.unref(); resolve(true); });
    } catch { resolve(false); }
  });
}

// action: 'up' | 'down' | 'mute'
function volumeKey(action) {
  const vk = action === 'up' ? 0xAF : action === 'down' ? 0xAE : 0xAD;
  const presses = action === 'mute' ? 1 : 5;
  const script = `
Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);'
for ($i = 0; $i -lt ${presses}; $i++) {
  [W.K]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)
  [W.K]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 40
}
`;
  return runPowerShell(script);
}

module.exports = { launch, lockPc, volumeKey, runPowerShell };
