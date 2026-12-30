// Usage: node test-api.js "command 1" "command 2" ...
const cmds = process.argv.slice(2);
(async () => {
  for (const text of cmds) {
    const t0 = Date.now();
    try {
      const res = await fetch('http://127.0.0.1:7777/api/command', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, speak: false }),
      });
      const data = await res.json();
      console.log(`[${Date.now() - t0}ms] > ${text}\n    < ${data.reply}`);
    } catch (e) { console.log(`> ${text}\n    ERROR ${e.message}`); }
  }
})();
