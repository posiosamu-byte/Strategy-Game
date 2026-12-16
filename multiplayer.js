'use strict';

const { createHash, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, 'src', 'map', 'maatiedot.js'), 'utf8');
const context = { window: {} };
vm.runInNewContext(source, context, { timeout: 1000, filename: 'maatiedot.js' });
const nations = new Set(Object.keys(context.window.NATIONS));

const PLAYER_TIMEOUT_MS = 180_000;
const MAX_ROOMS = 100;
const MAX_PLAYERS = 5;
const MAX_PENDING_COMMANDS = 256;
const MAX_COMMAND_BYTES = 8192;
const ROUND_DAYS = 14;
const DAY_MS = 86_400_000;
const PLAYER_FIELDS = [
  'laws', 'manpowerSpent', 'randomEvents', 'frontlineAssignments', 'frontlineEnabledEnemyId',
  'autoAdvanceEnabled', 'pendingAllianceProposal', 'justifiedWarGoals', 'warGoalJustifications',
  'mapView', 'selection'
];

function playerProfile(snapshot) {
  return Object.fromEntries(PLAYER_FIELDS.filter(key => Object.hasOwn(snapshot.data, key))
    .map(key => [key, structuredClone(snapshot.data[key])]));
}

function snapshotForPlayer(game, nationId) {
  const snapshot = structuredClone(game.snapshot);
  snapshot.playerId = nationId;
  const defaults = {
    laws: { conscription: 3, taxation: 20, corporateTax: 0 },
    manpowerSpent: 0,
    frontlineAssignments: [],
    frontlineEnabledEnemyId: null,
    autoAdvanceEnabled: false,
    pendingAllianceProposal: null,
    justifiedWarGoals: [],
    warGoalJustifications: [],
    selection: { regionId: null, cityId: null }
  };
  for (const key of PLAYER_FIELDS) {
    if (key !== 'mapView') delete snapshot.data[key];
  }
  Object.assign(snapshot.data, defaults, structuredClone(game.profiles.get(nationId) || {}));
  return snapshot;
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function roomError(status, message) {
  return Object.assign(new Error(message), { status });
}

function createLobby({ now = Date.now } = {}) {
  const rooms = new Map();

  function prune() {
    const currentTime = now();
    for (const [code, room] of rooms) {
      const host = room.players.find(player => player.host);
      if (!host || currentTime - host.lastSeen >= PLAYER_TIMEOUT_MS) {
        rooms.delete(code);
      } else if (!room.game && !room.preparing) {
        room.players = room.players.filter(player => currentTime - player.lastSeen < PLAYER_TIMEOUT_MS);
      }
    }
  }

  function getRoom(code) {
    prune();
    const room = rooms.get(code);
    if (!room) throw roomError(404, 'Room not found or host disconnected.');
    return room;
  }

  function makePlayer(body, host) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw roomError(400, 'Enter a player name and choose a valid nation.');
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!/^[a-zA-Z0-9 _-]{1,24}$/.test(name) || !nations.has(body.nationId)) {
      throw roomError(400, 'Enter a player name and choose a valid nation.');
    }
    const token = randomBytes(32).toString('hex');
    return { token, player: {
      name, nationId: body.nationId, host, tokenHash: hashToken(token), lastSeen: now(),
      lastClientSequence: 0, lastServerSequence: 0, lastActionHash: null
    } };
  }

  function publicRoom(room) {
    return {
      code: room.code,
      preparing: Boolean(room.preparing),
      started: Boolean(room.game),
      players: room.players.map(({ name, nationId, host }) => ({ name, nationId, host }))
    };
  }

  function authenticate(room, token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw roomError(401, 'Room session is invalid.');
    }
    const player = room.players.find(entry => entry.tokenHash === hashToken(token));
    if (!player) throw roomError(401, 'Room session expired.');
    player.lastSeen = now();
    return player;
  }

  function requireHost(player) {
    if (!player.host) throw roomError(403, 'Only the host can control the shared simulation.');
  }

  function requireGame(room) {
    if (!room.game) throw roomError(409, 'The game has not started.');
    return room.game;
  }

  function validateSnapshot(snapshot, hostNation) {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
      || snapshot.version !== 1 || snapshot.playerId !== hostNation
      || !Number.isSafeInteger(snapshot.savedAt) || !snapshot.data
      || typeof snapshot.data !== 'object' || Array.isArray(snapshot.data)
      || snapshot.data.version !== 1) {
      throw roomError(400, 'Invalid host game snapshot.');
    }
    const time = snapshot.data.time;
    if (!time || !Number.isSafeInteger(time.timestamp) || time.speed !== 2
      || time.paused !== true || time.dayProgress !== 0) {
      throw roomError(400, 'Invalid LAN game clock.');
    }
  }

  return {
    create(body) {
      prune();
      if (rooms.size >= MAX_ROOMS) throw roomError(503, 'The server has too many rooms.');
      const { token, player } = makePlayer(body, true);
      let code;
      do { code = randomBytes(4).toString('hex').toUpperCase(); } while (rooms.has(code));
      const room = { code, players: [player] };
      rooms.set(code, room);
      return { token, room: publicRoom(room) };
    },
    join(code, body) {
      const room = getRoom(code);
      if (room.game || room.preparing) throw roomError(409, 'This game is already starting.');
      const { token, player } = makePlayer(body, false);
      if (room.players.length >= MAX_PLAYERS) throw roomError(409, 'Room is full.');
      if (room.players.some(entry => entry.nationId === player.nationId)) {
        throw roomError(409, 'That nation is already selected.');
      }
      if (room.players.some(entry => entry.name.toLowerCase() === player.name.toLowerCase())) {
        throw roomError(409, 'That player name is already in use.');
      }
      room.players.push(player);
      return { token, room: publicRoom(room) };
    },
    status(code, token) {
      const room = getRoom(code);
      authenticate(room, token);
      return { room: publicRoom(room) };
    },
    leave(code, token) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      if (player.host) rooms.delete(code);
      else if (room.game || room.preparing) throw roomError(409, 'Players cannot leave once the game is starting; the host can close the room.');
      else room.players.splice(room.players.indexOf(player), 1);
      return { success: true };
    },
    prepare(code, token) {
      const room = getRoom(code);
      requireHost(authenticate(room, token));
      if (room.game) throw roomError(409, 'The game has already started.');
      if (room.players.length < 2) throw roomError(409, 'At least two players are required.');
      room.preparing = true;
      return { room: publicRoom(room) };
    },
    start(code, token, snapshot) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      requireHost(player);
      if (room.game) throw roomError(409, 'The game has already started.');
      if (room.players.length < 2) throw roomError(409, 'At least two players are required.');
      validateSnapshot(snapshot, player.nationId);
      const profiles = new Map(Object.entries(snapshot.data.lanProfiles || {}));
      profiles.set(player.nationId, playerProfile(snapshot));
      room.game = {
        snapshot: structuredClone(snapshot), revision: 0, nextSequence: 1, appliedThrough: 0, commands: [],
        turnIndex: 0, profiles
      };
      return { revision: 0 };
    },
    submitCommand(code, token, body) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      const game = requireGame(room);
      if (!body || !Number.isSafeInteger(body.clientSequence) || body.clientSequence < 1) {
        throw roomError(400, 'A positive client sequence is required.');
      }
      if (!body.action || typeof body.action !== 'object' || Array.isArray(body.action)
        || typeof body.action.type !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(body.action.type)
        || Buffer.byteLength(JSON.stringify(body.action)) > MAX_COMMAND_BYTES) {
        throw roomError(400, 'Invalid game command.');
      }
      const actionHash = hashToken(JSON.stringify(body.action));
      if (body.clientSequence === player.lastClientSequence) {
        if (actionHash !== player.lastActionHash) throw roomError(409, 'Command sequence was already used.');
        return { sequence: player.lastServerSequence };
      }
      if (body.clientSequence !== player.lastClientSequence + 1) {
        throw roomError(409, 'Commands must be submitted in sequence.');
      }
      if (game.commands.length >= MAX_PENDING_COMMANDS) {
        throw roomError(503, 'The host has too many pending commands.');
      }
      const command = {
        sequence: game.nextSequence++, nationId: player.nationId, action: structuredClone(body.action)
      };
      // The host must validate each action against its authoritative game state before applying it.
      game.commands.push(command);
      player.lastClientSequence = body.clientSequence;
      player.lastServerSequence = command.sequence;
      player.lastActionHash = actionHash;
      return { sequence: command.sequence };
    },
    world(code, token) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      const game = requireGame(room);
      return {
        revision: game.revision,
        appliedThrough: game.appliedThrough,
        nextClientSequence: player.lastClientSequence + 1,
        turnNation: room.players[game.turnIndex].nationId,
        players: publicRoom(room).players,
        profiles: Object.fromEntries([...game.profiles].map(([id, profile]) => [id, structuredClone(profile)])),
        snapshot: snapshotForPlayer(game, player.nationId)
      };
    },
    endTurn(code, token, body) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      const game = requireGame(room);
      if (!body || typeof body.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(body.requestId)) {
        throw roomError(400, 'A turn request ID is required.');
      }
      if (player.lastTurn?.requestId === body.requestId) {
        return { revision: player.lastTurn.revision, turnNation: player.lastTurn.turnNation };
      }
      if (room.players[game.turnIndex] !== player) throw roomError(403, 'It is not your turn.');
      if (!Number.isSafeInteger(body.revision) || body.revision !== game.revision) {
        throw roomError(409, 'The game revision has changed.');
      }
      validateSnapshot(body.snapshot, player.nationId);
      const lastPlayer = game.turnIndex === room.players.length - 1;
      const expectedTime = game.snapshot.data.time.timestamp + (lastPlayer ? ROUND_DAYS * DAY_MS : 0);
      if (body.snapshot.data.time.timestamp !== expectedTime) {
        throw roomError(409, lastPlayer
          ? 'The round must advance exactly 14 days.'
          : 'Time cannot advance until every player has ended their turn.');
      }
      if (body.snapshot.data.lanProfiles) {
        for (const other of room.players) {
          if (other !== player && body.snapshot.data.lanProfiles[other.nationId]) {
            game.profiles.set(other.nationId, structuredClone(body.snapshot.data.lanProfiles[other.nationId]));
          }
        }
      }
      game.snapshot = structuredClone(body.snapshot);
      game.profiles.set(player.nationId, playerProfile(body.snapshot));
      game.turnIndex = (game.turnIndex + 1) % room.players.length;
      game.revision++;
      const turnNation = room.players[game.turnIndex].nationId;
      player.lastTurn = { requestId: body.requestId, revision: game.revision, turnNation };
      return { revision: game.revision, turnNation };
    },
    commands(code, token) {
      const room = getRoom(code);
      requireHost(authenticate(room, token));
      const game = requireGame(room);
      return { revision: game.revision, appliedThrough: game.appliedThrough, commands: structuredClone(game.commands) };
    },
    commit(code, token) {
      const room = getRoom(code);
      const player = authenticate(room, token);
      requireHost(player);
      requireGame(room);
      throw roomError(409, 'Command commits are unavailable in turn-based games.');
    }
  };
}

module.exports = { createLobby };
