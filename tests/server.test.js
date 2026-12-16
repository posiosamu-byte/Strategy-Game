const assert = require('node:assert/strict');
const test = require('node:test');
const { createApiServer, validGameState, validUsername } = require('../server');
const { createLobby } = require('../multiplayer');
const lanTime = () => ({ timestamp: Date.UTC(2022, 1, 1), speed: 2, paused: true, dayProgress: 0 });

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

test('LAN rooms enforce five players, unique nations, and private room sessions', () => {
  const lobby = createLobby();
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  assert.equal(host.room.players.length, 1);
  assert.equal(host.room.players[0].host, true);
  assert.equal(Object.hasOwn(host.room.players[0], 'tokenHash'), false);
  assert.throws(() => lobby.join(host.room.code, { name: 'Guest', nationId: 'de' }), { status: 409 });
  assert.throws(() => lobby.join(host.room.code, { name: 'Guest', nationId: 'zz' }), { status: 400 });
  assert.throws(() => lobby.create(null), { status: 400 });
  const guests = ['fi', 'fr', 'pl', 'se'].map((nationId, index) =>
    lobby.join(host.room.code, { name: `Player ${index}`, nationId }));
  assert.equal(lobby.status(host.room.code, host.token).room.players.length, 5);
  assert.throws(() => lobby.join(host.room.code, { name: 'Sixth', nationId: 'gb' }), { status: 409 });
  assert.throws(() => lobby.status(host.room.code, 'bad'), { status: 401 });
  lobby.leave(host.room.code, guests[0].token);
  assert.equal(lobby.status(host.room.code, host.token).room.players.length, 4);
  lobby.leave(host.room.code, host.token);
  assert.throws(() => lobby.status(host.room.code, guests[1].token), { status: 404 });
});

test('LAN rooms expire disconnected guests and close when their host expires', () => {
  let time = 0;
  const lobby = createLobby({ now: () => time });
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  const guest = lobby.join(host.room.code, { name: 'Guest', nationId: 'fi' });
  time += 179_000;
  lobby.status(host.room.code, host.token);
  time += 2_000;
  assert.equal(lobby.status(host.room.code, host.token).room.players.length, 1);
  assert.throws(() => lobby.status(host.room.code, guest.token), { status: 401 });
  time += 180_000;
  assert.throws(() => lobby.status(host.room.code, host.token), { status: 404 });
});

test('LAN room API allows same-origin create and join, and rejects cross-origin changes', async () => {
  const server = createApiServer({ query: async () => ({ rows: [] }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, headers = {}) => fetch(baseUrl + url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  });
  try {
    const created = await post('/api/lan/rooms', { name: 'Host', nationId: 'de' });
    assert.equal(created.status, 201);
    const host = await created.json();
    const joined = await post(`/api/lan/rooms/${host.room.code}/join`, { name: 'Guest', nationId: 'fi' });
    assert.equal(joined.status, 201);
    const guest = await joined.json();
    const status = await fetch(`${baseUrl}/api/lan/rooms/${host.room.code}`, {
      headers: { Authorization: `Bearer ${guest.token}` }
    });
    assert.equal((await status.json()).room.players.length, 2);
    const denied = await post('/api/lan/rooms', { name: 'Other', nationId: 'fr' }, { Origin: 'https://other.example' });
    assert.equal(denied.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('only the host starts a game and legacy commits cannot change a turn-based game', () => {
  const lobby = createLobby();
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  const code = host.room.code;
  const guest = lobby.join(code, { name: 'Guest', nationId: 'fi' });
  const snapshot = { version: 1, playerId: 'de', savedAt: 1, data: { version: 1, value: 0, time: lanTime() } };
  assert.throws(() => lobby.start(code, guest.token, snapshot), { status: 403 });
  assert.throws(() => lobby.start(code, host.token, { ...snapshot, playerId: 'fi' }), { status: 400 });
  assert.deepEqual(lobby.start(code, host.token, snapshot), { revision: 0 });
  assert.throws(() => lobby.join(code, { name: 'Late', nationId: 'fr' }), { status: 409 });
  assert.throws(() => lobby.commands(code, guest.token), { status: 403 });
  const action = { type: 'move-troop', troopId: 7, nationId: 'de' };
  assert.deepEqual(lobby.submitCommand(code, guest.token, { clientSequence: 1, action }), { sequence: 1 });
  assert.deepEqual(lobby.submitCommand(code, guest.token, { clientSequence: 1, action }), { sequence: 1 });
  assert.throws(() => lobby.submitCommand(code, guest.token, {
    clientSequence: 1, action: { ...action, troopId: 8 }
  }), { status: 409 });
  assert.throws(() => lobby.submitCommand(code, guest.token, { clientSequence: 3, action }), { status: 409 });
  assert.equal(lobby.commands(code, host.token).commands[0].nationId, 'fi');
  assert.throws(() => lobby.commit(code, guest.token, { revision: 0, through: 1, snapshot }), { status: 403 });
  assert.throws(() => lobby.commit(code, host.token, { revision: 0, through: 2, snapshot }), { status: 409 });
  snapshot.data.value = 42;
  assert.equal(lobby.world(code, guest.token).snapshot.data.value, 0);
  assert.throws(() => lobby.commit(code, host.token, { revision: 0, through: 1, snapshot }), { status: 409 });
  assert.equal(lobby.world(code, guest.token).snapshot.data.value, 0);
  assert.equal(lobby.world(code, guest.token).nextClientSequence, 2);
  assert.equal(lobby.world(code, guest.token).appliedThrough, 0);
});

test('started games retain disconnected guest sessions while the host remains active', () => {
  let time = 0;
  const lobby = createLobby({ now: () => time });
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  const code = host.room.code;
  const guest = lobby.join(code, { name: 'Guest', nationId: 'fi' });
  lobby.start(code, host.token, { version: 1, playerId: 'de', savedAt: 1, data: { version: 1, time: lanTime() } });
  time += 179_000;
  lobby.status(code, host.token);
  time += 2_000;
  assert.equal(lobby.status(code, guest.token).room.players.length, 2);
});

test('turn handoff preserves each nation’s own settings and the shared world', () => {
  const lobby = createLobby();
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  const code = host.room.code;
  const guest = lobby.join(code, { name: 'Guest', nationId: 'fi' });
  const state = {
    version: 1, playerId: 'de', savedAt: 1,
    data: { version: 1, time: lanTime(), owners: { a: 'de' }, laws: { taxation: 25 }, manpowerSpent: 12,
      lanProfiles: { fi: { laws: { taxation: 15 }, manpowerSpent: 3 } },
      frontlineAssignments: [[7, 'fr']], justifiedWarGoals: [], warGoalJustifications: [] }
  };
  lobby.start(code, host.token, state);
  const requestId = '12345678-1234-1234-1234-123456789abc';
  assert.throws(() => lobby.endTurn(code, guest.token, { requestId, revision: 0, snapshot: state }), { status: 403 });
  assert.deepEqual(lobby.endTurn(code, host.token, { requestId, revision: 0, snapshot: state }), {
    revision: 1, turnNation: 'fi'
  });
  assert.deepEqual(lobby.endTurn(code, host.token, { requestId, revision: 0, snapshot: state }), {
    revision: 1, turnNation: 'fi'
  });
  const incoming = lobby.world(code, guest.token);
  assert.equal(incoming.snapshot.playerId, 'fi');
  assert.equal(incoming.snapshot.data.owners.a, 'de');
  assert.equal(incoming.snapshot.data.laws.taxation, 15);
  assert.equal(incoming.snapshot.data.frontlineAssignments.length, 0);
  assert.equal(incoming.profiles.de.manpowerSpent, 12);
  incoming.snapshot.data.owners.a = 'fi';
  incoming.snapshot.data.laws.taxation = 10;
  incoming.snapshot.data.lanProfiles.de = { ...incoming.profiles.de, manpowerSpent: 20 };
  incoming.snapshot.data.time.timestamp += 14 * 86400000;
  lobby.endTurn(code, guest.token, {
    requestId: 'abcdefab-1234-1234-1234-123456789abc', revision: 1, snapshot: incoming.snapshot
  });
  const returned = lobby.world(code, host.token);
  assert.equal(returned.turnNation, 'de');
  assert.equal(returned.snapshot.data.owners.a, 'fi');
  assert.equal(returned.snapshot.data.laws.taxation, 25);
  assert.equal(returned.snapshot.data.manpowerSpent, 20);
  assert.deepEqual(returned.snapshot.data.frontlineAssignments, [[7, 'fr']]);
});

test('LAN time advances exactly two weeks after every player has ended a turn', () => {
  const lobby = createLobby();
  const host = lobby.create({ name: 'Host', nationId: 'de' });
  const code = host.room.code;
  const second = lobby.join(code, { name: 'Second', nationId: 'fi' });
  const third = lobby.join(code, { name: 'Third', nationId: 'fr' });
  const initial = { version: 1, playerId: 'de', savedAt: 1, data: { version: 1, time: lanTime() } };
  lobby.start(code, host.token, initial);
  const requestId = '12345678-1234-1234-1234-123456789abc';
  const early = structuredClone(initial);
  early.data.time.timestamp += 86400000;
  assert.throws(() => lobby.endTurn(code, host.token, { requestId, revision: 0, snapshot: early }), { status: 409 });
  lobby.endTurn(code, host.token, { requestId, revision: 0, snapshot: initial });
  const secondState = lobby.world(code, second.token).snapshot;
  lobby.endTurn(code, second.token, { requestId, revision: 1, snapshot: secondState });
  const lastState = lobby.world(code, third.token).snapshot;
  assert.equal(lastState.data.time.timestamp, initial.data.time.timestamp);
  lastState.data.time.timestamp += 13 * 86400000;
  assert.throws(() => lobby.endTurn(code, third.token, { requestId, revision: 2, snapshot: lastState }), { status: 409 });
  lastState.data.time.timestamp += 2 * 86400000;
  assert.throws(() => lobby.endTurn(code, third.token, { requestId, revision: 2, snapshot: lastState }), { status: 409 });
  lastState.data.time.timestamp -= 86400000;
  lobby.endTurn(code, third.token, { requestId, revision: 2, snapshot: lastState });
  assert.equal(lobby.world(code, host.token).snapshot.data.time.timestamp, initial.data.time.timestamp + 14 * 86400000);
  assert.equal(lobby.world(code, host.token).turnNation, 'de');
  assert.deepEqual(lobby.endTurn(code, third.token, { requestId, revision: 2, snapshot: lastState }), {
    revision: 3, turnNation: 'de'
  });
  const nextId = 'abcdefab-1234-1234-1234-123456789abc';
  lobby.endTurn(code, host.token, { requestId: nextId, revision: 3, snapshot: lobby.world(code, host.token).snapshot });
  lobby.endTurn(code, second.token, { requestId: nextId, revision: 4, snapshot: lobby.world(code, second.token).snapshot });
  const nextLast = lobby.world(code, third.token).snapshot;
  assert.equal(nextLast.data.time.timestamp, initial.data.time.timestamp + 14 * 86400000);
  nextLast.data.time.timestamp += 14 * 86400000;
  lobby.endTurn(code, third.token, { requestId: nextId, revision: 5, snapshot: nextLast });
  assert.equal(lobby.world(code, host.token).snapshot.data.time.timestamp, initial.data.time.timestamp + 28 * 86400000);
});

test('LAN game protocol rejects legacy commits over HTTP', async () => {
  const server = createApiServer({ query: async () => ({ rows: [] }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/lan/rooms`;
  const post = (url, body, token) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  });
  try {
    const host = await (await post(base, { name: 'Host', nationId: 'de' })).json();
    const roomUrl = `${base}/${host.room.code}`;
    const guest = await (await post(`${roomUrl}/join`, { name: 'Guest', nationId: 'fi' })).json();
    const snapshot = { version: 1, playerId: 'de', savedAt: 1, data: { version: 1, turn: 1, time: lanTime() } };
    assert.equal((await post(`${roomUrl}/start`, { snapshot }, guest.token)).status, 403);
    assert.equal((await post(`${roomUrl}/start`, { snapshot }, host.token)).status, 200);
    const submitted = await post(`${roomUrl}/commands`, {
      clientSequence: 1, action: { type: 'move-troop', troopId: 7 }
    }, guest.token);
    assert.equal(submitted.status, 201);
    const pending = await fetch(`${roomUrl}/commands`, { headers: { Authorization: `Bearer ${host.token}` } });
    assert.equal((await pending.json()).commands[0].nationId, 'fi');
    snapshot.data.turn = 2;
    const committed = await post(`${roomUrl}/commit`, { revision: 0, through: 1, snapshot }, host.token);
    assert.equal(committed.status, 409);
    const world = await fetch(`${roomUrl}/world`, { headers: { Authorization: `Bearer ${guest.token}` } });
    const result = await world.json();
    assert.equal(result.snapshot.data.turn, 1);
    assert.equal(result.appliedThrough, 0);
    assert.equal(result.nextClientSequence, 2);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
