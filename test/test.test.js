const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const os = require('node:os');
const fs = require('node:fs');
const { isWithinRoot, resolveStaticPath } = require('../server');
let base;
let server;

async function freePort() {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

test.before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore'
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) throw new Error(`Test server exited with ${server.exitCode}`);
    try {
      const response = await fetch(`${base}/api/state`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  server.kill('SIGTERM');
  throw new Error('Test server did not become ready');
});
test.after(() => { if (server && server.exitCode === null) server.kill('SIGTERM'); });

async function reset() { await fetch(`${base}/api/reset`, { method: 'POST' }); }
async function post(client, scenario, key = 'stable-key', replayIndex = 0) {
  return fetch(`${base}/api/order`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client, scenario, idempotencyKey: client === 'resilient' ? key : null, replayIndex, conflict: scenario === 'conflict' })
  });
}
async function state() { return fetch(`${base}/api/state`).then(r => r.json()); }

test('server exposes eight deterministic fault scenarios', async () => {
  const s = await state();
  assert.equal(s.scenarios.length, 8);
  assert.ok(s.scenarios.some(x => x.phase === 'after commit'));
});
test('idempotent replay does not create a second order', async () => {
  await reset();
  await post('resilient', 'double-replay', 'order-key', 0);
  await post('resilient', 'double-replay', 'order-key', 1);
  const s = await state();
  assert.equal(s.orders.length, 1);
  assert.equal(s.events.filter(x => x.type === 'dedupe').length, 1);
});
test('naive retry after response loss duplicates a committed order', async () => {
  await reset();
  await post('naive', 'postcommit-timeout');
  await post('naive', 'postcommit-timeout');
  assert.equal((await state()).orders.length, 2);
});
test('conflict returns 409 and creates no order', async () => {
  await reset();
  const r = await post('resilient', 'conflict');
  assert.equal(r.status, 409);
  assert.equal((await state()).orders.length, 0);
});
test('pre-commit failures do not mutate the server', async () => {
  await reset();
  for (const id of ['precommit-timeout', 'http503-before']) {
    const r = await post('resilient', id);
    assert.ok([503, 504].includes(r.status));
  }
  assert.equal((await state()).orders.length, 0);
});


test('static path containment rejects traversal and prefix-sibling paths without opening them', () => {
  const root = path.resolve('/tmp/syncproof-fixture/public');
  assert.equal(resolveStaticPath(root, '/styles.css'), path.join(root, 'styles.css'));
  assert.equal(resolveStaticPath(root, '/../../private-fixture/secret.txt'), null);
  assert.equal(resolveStaticPath(root, '/../public-backup/secret.txt'), null);
  assert.equal(resolveStaticPath(root, '/%2e%2e/public-backup/secret.txt'), null);
  assert.equal(resolveStaticPath(root, '/%zz'), null);
  assert.equal(isWithinRoot(root, path.resolve(root + '-sibling', 'secret.txt')), false);
});

test('real-path containment rejects a symlink that targets a sibling directory', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'syncproof-containment-'));
  const root = path.join(temp, 'public');
  const sibling = path.join(temp, 'public-backup');
  fs.mkdirSync(root);
  fs.mkdirSync(sibling);
  fs.symlinkSync(sibling, path.join(root, 'linked-backup'), 'dir');
  const resolvedLink = fs.realpathSync(path.join(root, 'linked-backup'));
  assert.equal(isWithinRoot(fs.realpathSync(root), resolvedLink), false);
  fs.rmSync(temp, { recursive: true, force: true });
});
