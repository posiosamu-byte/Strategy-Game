'use strict';

const $ = id => document.getElementById(id);
const storageKey = 'warfront-lan-room';
let session = null;
let requestPending = false;
let leaving = false;
let refreshing = false;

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
  // The host can change (for example when the host leaves), so take it from the room.
  const self = room.players.find(player => player.nationId === session.nationId);
  if (self) session.host = Boolean(self.host);
  sessionStorage.setItem(storageKey, JSON.stringify(session));
  $('join-form').hidden = true;
  $('room').hidden = false;
  $('start').hidden = !session.host || room.started;
  if (!requestPending) $('start').disabled = false;
  $('room-code').textContent = room.code;
  $('players').replaceChildren();
  for (const player of room.players) {
    const item = document.createElement('li');
    const nation = window.NATIONS[player.nationId]?.name ?? player.nationId;
    const tags = [player.host ? 'host' : '', player.nationId === session.nationId ? 'you' : ''].filter(Boolean);
    item.textContent = `${player.name} — ${nation}${tags.length ? ` (${tags.join(', ')})` : ''}`;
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
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (error) { data = {}; }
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
  if (!session || leaving || refreshing) return;
  refreshing = true;
  const current = session;
  try {
    const result = await request(`/api/lan/rooms/${current.code}`, {
      headers: { Authorization: `Bearer ${current.token}` }
    });
    if (session !== current || leaving) return;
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
  } finally {
    refreshing = false;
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
// Leaving must always work: the local session is dropped even if the server cannot be reached.
async function leaveRoom(keepalive = false) {
  if (!session || leaving) return;
  leaving = true;
  const current = session;
  $('leave').disabled = true;
  let problem = '';
  try {
    await request(`/api/lan/rooms/${current.code}/leave`, {
      method: 'POST', headers: { Authorization: `Bearer ${current.token}` }, keepalive
    });
  } catch (error) {
    if (error.status !== 401 && error.status !== 404) problem = error.message;
  }
  clearSession();
  showStatus(problem ? `You left the room, but the server did not confirm it: ${problem}` : 'You left the room.');
  leaving = false;
  requestPending = false;
  $('leave').disabled = false;
  $('create').disabled = $('join').disabled = false;
}
$('leave').addEventListener('click', () => leaveRoom());
document.querySelector('a[href="paa_valikko.html"]').addEventListener('click', event => {
  if (!session) return;
  event.preventDefault();
  const href = event.currentTarget.href;
  leaveRoom(true).finally(() => { window.location.href = href; });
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
setInterval(refreshRoom, 2000);
