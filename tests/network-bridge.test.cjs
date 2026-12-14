const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClassroomBridge } = require('../electron/classroom-bridge.cjs');
test('export bridge requires teacher secret, rejects remote origins and encodes student code only', async t => {
  const bridge = await createClassroomBridge(); t.after(() => bridge.close());
  const secret = bridge.pairing.split(':')[1];
  const post = (operation, token = secret, origin = 'null') => fetch(bridge.url, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ operation, request: { localOnly: true } }),
  });
  assert.equal((await post('start', '')).status, 401);
  assert.equal((await post('start', secret, 'https://example.com')).status, 403);
  const status = await post('status');
  assert.equal((await status.json()).active, false);
  const started = await (await post('start')).json();
  assert.equal(started.active, true);
  assert.match(started.joinLinks[0].qr, /^data:image\/svg\+xml;base64,/);
  assert.equal(new URL(started.joinLinks[0].url).hash, '#code=' + started.code);
  assert(!JSON.stringify(started).includes(secret));
  await post('stop');
  assert.equal((await (await post('status')).json()).active, false);
});
