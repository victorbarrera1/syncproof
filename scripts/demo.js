const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const base = 'http://127.0.0.1:3000';
let server;
async function isSyncProof() {
  try {
    const response = await fetch(`${base}/api/state`);
    if (!response.ok) return false;
    const state = await response.json();
    return state.health === 'local' && state.scenarios.length === 8;
  } catch { return false; }
}
async function stopServer() {
  if (!server) return;
  server.kill('SIGTERM');
  await new Promise(resolve => server.once('exit', resolve));
}
(async () => {
  if (!await isSyncProof()) {
    server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: '3000' }, stdio: 'inherit' });
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (server.exitCode !== null) throw new Error(`Local server exited with code ${server.exitCode}`);
      if (await isSyncProof()) { ready = true; break; }
      await delay(100);
    }
    if (!ready) throw new Error('SyncProof server did not become ready on port 3000');
  }
  console.log('Running the Chromium demo and saving the screenshot/results...');
  const result = spawnSync(process.execPath, ['test/browser.js'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(stopServer);
