const assert = require('node:assert/strict');
const test = require('node:test');
const { createApiServer, validGameState, validUsername } = require('../server');

test('account names accept only the documented ASCII characters and length', () => {
  assert.equal(validUsername('frontline_12'), true);
  assert.equal(validUsername('ab'), false);
  assert.equal(validUsername('name with spaces'), false);
  assert.equal(validUsername('x'.repeat(25)), false);
});

test('save API requires a versioned campaign snapshot with a player identity', () => {
  const gameState = {
    version: 1,
    playerId: 'fi',
    savedAt: Date.now(),
    data: { version: 1 }
  };
  assert.equal(validGameState(gameState), true);
  assert.equal(validGameState({ ...gameState, playerId: null }), false);
  assert.equal(validGameState({ ...gameState, data: [] }), false);
  assert.equal(validGameState({ ...gameState, savedAt: 'today' }), false);
});

test('save management requires a session and rejects cross-origin mutations', async () => {
  const server = createApiServer({ query: async () => ({ rows: [] }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const saves = await fetch(`${baseUrl}/api/saves`);
    assert.equal(saves.status, 401);
    const mutation = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'https://other.example' }
    });
    assert.equal(mutation.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
