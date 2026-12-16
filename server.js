'use strict';

const http = require('node:http');
const {
  createHash,
  randomBytes,
  randomUUID,
  scrypt: scryptCallback
} = require('node:crypto');
const { promisify } = require('node:util');
const { Pool } = require('pg');
const { createLobby } = require('./multiplayer');

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const MAX_BODY_BYTES = 1_500_000;
const MAX_SAVES_PER_ACCOUNT = 20;
const passwordAttempts = new Map();

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function validUsername(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,24}$/.test(value);
}

function validGameState(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && value.version === 1 && typeof value.playerId === 'string'
    && Number.isSafeInteger(value.savedAt) && value.data
    && typeof value.data === 'object' && !Array.isArray(value.data)
    && value.data.version === 1;
}

function getClientIp(request) {
  return request.socket.remoteAddress || 'unknown';
}

function passwordRateLimited(ip) {
  const now = Date.now();
  const attempts = (passwordAttempts.get(ip) || []).filter(time => now - time < 15 * 60_000);
  passwordAttempts.set(ip, attempts);
  return attempts.length >= 10;
}

function recordPasswordAttempt(ip) {
  const now = Date.now();
  const attempts = (passwordAttempts.get(ip) || []).filter(time => now - time < 15 * 60_000);
  attempts.push(now);
  passwordAttempts.set(ip, attempts);
}

function sendJson(response, status, value, headers = {}) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  response.end(body);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    let oversized = false;
    request.on('data', chunk => {
      if (oversized) return;
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        oversized = true;
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
      }
    });
    request.on('end', () => {
      if (oversized) return;
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }));
      }
    });
    request.on('error', reject);
  });
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => {
    const separator = part.indexOf('=');
    if (separator < 0) return ['', ''];
    return [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())];
  }).filter(([key]) => key));
}

function sessionCookie(token, request) {
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`;
}

function clearSessionCookie(request) {
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`;
}

function createApiServer(pool) {
  const lobby = createLobby();
  async function requireAccount(request) {
    const token = parseCookies(request.headers.cookie).session;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const result = await pool.query(
      `SELECT accounts.id, accounts.username
       FROM sessions JOIN accounts ON accounts.id = sessions.account_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [hashToken(token)]
    );
    return result.rows[0] || null;
  }

  async function handle(request, response) {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    const { pathname } = url;
    if (!pathname.startsWith('/api/')) {
      sendJson(response, 404, { error: 'Not found.' });
      return;
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      const origin = request.headers.origin;
      const expectedOrigin = `${request.headers['x-forwarded-proto'] || 'http'}://${request.headers.host}`;
      if (origin && origin !== expectedOrigin) {
        sendJson(response, 403, { error: 'Cross-origin requests are not allowed.' });
        return;
      }
    }

    if (request.method === 'POST' && pathname === '/api/lan/rooms') {
      sendJson(response, 201, lobby.create(await readJson(request)));
      return;
    }
    const roomPath = pathname.match(/^\/api\/lan\/rooms\/([A-F0-9]{8})(?:\/(join|leave|prepare|start|world|turn|commands|commit))?$/);
    if (roomPath) {
      const [, code, action] = roomPath;
      const token = request.headers.authorization?.replace(/^Bearer /, '');
      if (request.method === 'POST' && action === 'join') {
        sendJson(response, 201, lobby.join(code, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && action === 'leave') {
        sendJson(response, 200, lobby.leave(code, token));
        return;
      }
      if (request.method === 'POST' && action === 'prepare') {
        sendJson(response, 200, lobby.prepare(code, token));
        return;
      }
      if (request.method === 'POST' && action === 'start') {
        const body = await readJson(request);
        sendJson(response, 200, lobby.start(code, token, body?.snapshot));
        return;
      }
      if (request.method === 'POST' && action === 'commands') {
        sendJson(response, 201, lobby.submitCommand(code, token, await readJson(request)));
        return;
      }
      if (request.method === 'GET' && action === 'commands') {
        sendJson(response, 200, lobby.commands(code, token));
        return;
      }
      if (request.method === 'GET' && action === 'world') {
        sendJson(response, 200, lobby.world(code, token));
        return;
      }
      if (request.method === 'POST' && action === 'turn') {
        sendJson(response, 200, lobby.endTurn(code, token, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && action === 'commit') {
        sendJson(response, 200, lobby.commit(code, token, await readJson(request)));
        return;
      }
      if (request.method === 'GET' && !action) {
        sendJson(response, 200, lobby.status(code, token));
        return;
      }
      sendJson(response, 404, { error: 'Not found.' });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/auth/me') {
      const account = await requireAccount(request);
      sendJson(response, 200, { user: account ? { username: account.username } : null });
      return;
    }

    if (request.method === 'POST' && ['/api/auth/register', '/api/auth/login'].includes(pathname)) {
      const ip = getClientIp(request);
      if (passwordRateLimited(ip)) {
        sendJson(response, 429, { error: 'Too many account attempts. Try again later.' });
        return;
      }
      const body = await readJson(request);
      if (!validUsername(body.username) || typeof body.password !== 'string'
        || body.password.length < 10 || body.password.length > 128) {
        sendJson(response, 400, {
          error: 'Use a 3–24 character username (letters, numbers, _ or -) and a 10–128 character password.'
        });
        return;
      }
      recordPasswordAttempt(ip);
      const username = body.username.toLowerCase();
      if (pathname === '/api/auth/register') {
        const salt = randomBytes(16);
        const passwordHash = await scrypt(body.password, salt, 64);
        try {
          const result = await pool.query(
            `INSERT INTO accounts (username, password_salt, password_hash)
             VALUES ($1, $2, $3) RETURNING id, username`,
            [username, salt.toString('hex'), passwordHash.toString('hex')]
          );
          await createSession(result.rows[0].id, request, response);
        } catch (error) {
          if (error.code === '23505') {
            sendJson(response, 409, { error: 'That username is already taken.' });
            return;
          }
          throw error;
        }
        return;
      }
      const result = await pool.query(
        'SELECT id, username, password_salt, password_hash FROM accounts WHERE username = $1',
        [username]
      );
      const account = result.rows[0];
      const salt = account ? Buffer.from(account.password_salt, 'hex') : randomBytes(16);
      const expected = account ? Buffer.from(account.password_hash, 'hex') : randomBytes(64);
      const actual = await scrypt(body.password, salt, 64);
      if (!account || !actual.equals(expected)) {
        sendJson(response, 401, { error: 'Username or password is incorrect.' });
        return;
      }
      await createSession(account.id, request, response);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/auth/logout') {
      const token = parseCookies(request.headers.cookie).session;
      if (token && /^[a-f0-9]{64}$/.test(token)) {
        await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
      }
      sendJson(response, 200, { success: true }, { 'Set-Cookie': clearSessionCookie(request) });
      return;
    }

    const account = await requireAccount(request);
    if (!account) {
      sendJson(response, 401, { error: 'Sign in to manage saved games.' });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/saves') {
      const result = await pool.query(
        `SELECT id, name, country_id AS "countryId", created_at AS "createdAt",
                updated_at AS "updatedAt"
         FROM game_saves WHERE account_id = $1 ORDER BY updated_at DESC`,
        [account.id]
      );
      sendJson(response, 200, { saves: result.rows });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/saves') {
      const body = await readJson(request);
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 48 || !/^[a-z]{2}$/.test(body.countryId)
        || !validGameState(body.gameState) || body.gameState.playerId !== body.countryId) {
        sendJson(response, 400, { error: 'Provide a save name, valid country and game state.' });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT id FROM accounts WHERE id = $1 FOR UPDATE', [account.id]);
        const count = await client.query(
          'SELECT count(*)::int AS count FROM game_saves WHERE account_id = $1',
          [account.id]
        );
        if (count.rows[0].count >= MAX_SAVES_PER_ACCOUNT) {
          await client.query('ROLLBACK');
          sendJson(response, 409, { error: `You can keep up to ${MAX_SAVES_PER_ACCOUNT} saves.` });
          return;
        }
        const result = await client.query(
          `INSERT INTO game_saves (id, account_id, name, country_id, game_state)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           RETURNING id, name, country_id AS "countryId", created_at AS "createdAt",
                     updated_at AS "updatedAt"`,
          [randomUUID(), account.id, name, body.countryId, JSON.stringify(body.gameState)]
        );
        await client.query('COMMIT');
        sendJson(response, 201, { save: result.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      return;
    }

    const savePath = pathname.match(/^\/api\/saves\/([0-9a-f-]{36})$/i);
    if (request.method === 'GET' && savePath) {
      const result = await pool.query(
        `SELECT id, name, country_id AS "countryId", game_state AS "gameState",
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM game_saves WHERE id = $1 AND account_id = $2`,
        [savePath[1], account.id]
      );
      if (!result.rows[0]) {
        sendJson(response, 404, { error: 'Saved game not found.' });
        return;
      }
      sendJson(response, 200, { save: result.rows[0] });
      return;
    }

    if (request.method === 'DELETE' && savePath) {
      const result = await pool.query(
        'DELETE FROM game_saves WHERE id = $1 AND account_id = $2',
        [savePath[1], account.id]
      );
      if (!result.rowCount) {
        sendJson(response, 404, { error: 'Saved game not found.' });
        return;
      }
      sendJson(response, 200, { success: true });
      return;
    }

    sendJson(response, 404, { error: 'Not found.' });
  }

  async function createSession(accountId, request, response) {
    const token = randomBytes(32).toString('hex');
    await pool.query(
      `INSERT INTO sessions (token_hash, account_id, expires_at)
       VALUES ($1, $2, now() + interval '30 days')`,
      [hashToken(token), accountId]
    );
    await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
    sendJson(response, 200, { user: { username: (await pool.query(
      'SELECT username FROM accounts WHERE id = $1', [accountId]
    )).rows[0].username } }, { 'Set-Cookie': sessionCookie(token, request) });
  }

  return http.createServer((request, response) => {
    handle(request, response).catch(error => {
      if (response.headersSent || response.destroyed) return;
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error('API request failed:', error);
      sendJson(response, 500, { error: 'The request could not be completed.' });
    });
  });
}

async function initializeDatabase(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id BIGSERIAL PRIMARY KEY,
      username VARCHAR(24) NOT NULL,
      password_salt CHAR(32) NOT NULL,
      password_hash CHAR(128) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_username_lower_idx
      ON accounts (lower(username));
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash CHAR(64) PRIMARY KEY,
      account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS game_saves (
      id UUID PRIMARY KEY,
      account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      name VARCHAR(48) NOT NULL,
      country_id CHAR(2) NOT NULL,
      game_state JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS game_saves_account_updated_idx
      ON game_saves (account_id, updated_at DESC);
  `);
}

async function ensureDatabaseExists(config) {
  if (!/^[a-zA-Z0-9_-]{1,63}$/.test(config.database)) {
    throw new Error('DB_NAME must contain only letters, numbers, underscores or hyphens.');
  }
  const adminPool = new Pool({ ...config, database: 'postgres' });
  try {
    const result = await adminPool.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [config.database]
    );
    if (!result.rowCount) {
      try {
        await adminPool.query(`CREATE DATABASE "${config.database.replace(/"/g, '""')}"`);
      } catch (error) {
        if (error.code !== '42P04') throw error;
      }
    }
  } finally {
    await adminPool.end();
  }
}

if (require.main === module) {
  const config = {
    host: process.env.DB_HOST || 'db',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'gameuser',
    password: process.env.DB_PASSWORD || 'gamepassword',
    database: process.env.DB_NAME || 'Strategy-Game'
  };
  const pool = new Pool(config);
  ensureDatabaseExists(config).then(() => initializeDatabase(pool)).then(() => {
    const server = createApiServer(pool);
    const port = Number(process.env.PORT || 3000);
    server.listen(port, '0.0.0.0', () => console.log(`Save API listening on ${port}.`));
  }).catch(error => {
    console.error('Could not initialize the save API database:', error);
    process.exitCode = 1;
  });
}

module.exports = { createApiServer, initializeDatabase, validGameState, validUsername };
