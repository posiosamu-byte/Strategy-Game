'use strict';

const $ = id => document.getElementById(id);
const storageKey = 'warfront-lan-room';
let session = null;
let requestPending = false;

for (const [id, nation] of Object.entries(window.NATIONS).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
  const option = document.createElement('option');
  option.value = id;
  option.textContent = nation.name;
  $('nation').appendChild(option);
}

function showStatus(message) {
  $('status').textContent = message;
}

function showRoom(room) {
  session.players = room.players;
  sessionStorage.setItem(storageKey, JSON.stringify(session));
  $('join-form').hidden = true;
  $('room').hidden = false;
  $('start').hidden = !session.host || room.started;
  $('room-code').textContent = room.code;
  $('players').replaceChildren();
  for (const player of room.players) {
    const item = document.createElement('li');
    item.textContent = `${player.name} — ${window.NATIONS[player.nationId].name}${player.host ? ' (host)' : ''}`;
    $('players').appendChild(item);
  }
}

function clearSession() {
  session = null;
  sessionStorage.removeItem(storageKey);
  $('join-form').hidden = false;
  $('room').hidden = true;
}

async function request(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || `Server returned ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function joinRoom(create) {
  if (requestPending) return;
  const code = $('code').value.trim().toUpperCase();
  if (!create && !/^[A-F0-9]{8}$/.test(code)) {
    showStatus('Enter the eight-character room code.');
    return;
  }
  requestPending = true;
  $('create').disabled = $('join').disabled = true;
  try {
    const path = create ? '/api/lan/rooms' : `/api/lan/rooms/${code}/join`;
    const result = await request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('name').value, nationId: $('nation').value })
    });
    session = {
      code: result.room.code, token: result.token, nationId: $('nation').value,
      host: create, players: result.room.players
    };
    sessionStorage.setItem(storageKey, JSON.stringify(session));
    showRoom(result.room);
    showStatus('Room connected.');
  } catch (error) {
    showStatus(`Could not connect: ${error.message}`);
  } finally {
    requestPending = false;
    $('create').disabled = $('join').disabled = false;
  }
}

async function refreshRoom() {
  if (!session) return;
  const current = session;
  try {
    const result = await request(`/api/lan/rooms/${current.code}`, {
      headers: { Authorization: `Bearer ${current.token}` }
    });
    if (session !== current) return;
    showRoom(result.room);
    if (result.room.started) {
      window.location.href = `map/kartta.html?country=${encodeURIComponent(session.nationId)}&mode=lan`;
      return;
    }
    showStatus(result.room.preparing ? 'The host is preparing the game.' : 'Room connected.');
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401 || error.status === 404) clearSession();
    showStatus(`Room unavailable: ${error.message}`);
  }
}

$('create').addEventListener('click', () => joinRoom(true));
$('join').addEventListener('click', () => joinRoom(false));
$('start').addEventListener('click', async () => {
  if (!session || requestPending) return;
  requestPending = true;
  $('start').disabled = true;
  try {
    const result = await request(`/api/lan/rooms/${session.code}/prepare`, {
      method: 'POST', headers: { Authorization: `Bearer ${session.token}` }
    });
    showRoom(result.room);
    window.location.href = `map/kartta.html?country=${encodeURIComponent(session.nationId)}&mode=lan`;
  } catch (error) {
    showStatus(`Could not start: ${error.message}`);
    requestPending = false;
    $('start').disabled = false;
  }
});
$('leave').addEventListener('click', async () => {
  if (!session || requestPending) return;
  requestPending = true;
  $('leave').disabled = true;
  try {
    await request(`/api/lan/rooms/${session.code}/leave`, {
      method: 'POST', headers: { Authorization: `Bearer ${session.token}` }
    });
    clearSession();
    showStatus('You left the room.');
  } catch (error) {
    if (error.status === 401 || error.status === 404) clearSession();
    showStatus(`Could not leave: ${error.message}`);
  } finally {
    requestPending = false;
    $('leave').disabled = false;
  }
});

const stored = sessionStorage.getItem(storageKey);
if (stored) {
  try {
    const saved = JSON.parse(stored);
    if (typeof saved.code === 'string' && /^[A-F0-9]{8}$/.test(saved.code)
      && typeof saved.token === 'string' && /^[a-f0-9]{64}$/.test(saved.token)
      && typeof saved.nationId === 'string' && typeof saved.host === 'boolean'
      && Array.isArray(saved.players)) session = saved;
    else clearSession();
  } catch (error) {
    clearSession();
    showStatus(`Could not restore room session: ${error.message}`);
  }
}
if (session) refreshRoom();
setInterval(refreshRoom, 5000);
