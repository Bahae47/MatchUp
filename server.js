// Local accounts and games. Only the files listed below are public.
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const types = {
  '/index.html': 'text/html', '/styles.css': 'text/css',
  '/matches.js': 'text/javascript', '/app.js': 'text/javascript',
  '/player-card.js': 'text/javascript',
  '/inbox.js': 'text/javascript',
  '/teams.js': 'text/javascript',
  '/assets/icons.js': 'text/javascript', '/assets/mark.png': 'image/png',
  '/assets/football.webp': 'image/webp', '/assets/christmas.webp': 'image/webp'
};
for (let n = 1; n <= 6; n++) types['/assets/pitch-' + n + '.webp'] = 'image/webp';

function serveFile(request, response) {
  const file = request.url === '/' ? '/index.html' : request.url;
  if (!Object.hasOwn(types, file)) {
    response.writeHead(404).end();
    return;
  }
  fs.readFile(path.join(__dirname, file), (error, data) => {
    if (error) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': types[file], 'Cache-Control': 'no-store' });
    // A static copy of index.html keeps its offline demo mode.
    response.end(file === '/index.html' ? data.toString().replace('<html lang="en">', '<html lang="en" data-accounts>') : data);
  });
}

async function readBody(request) {
  const limit = request.url === '/api/profile' ? 104096 : 4096;
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > limit) return null;
  }
  try {
    const data = JSON.parse(body);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  return null;
}

function createServer(filename = path.join(__dirname, 'database', 'matchup.sqlite')) {
  const db = new DatabaseSync(filename);
  db.exec(fs.readFileSync(path.join(__dirname, 'database', 'local.sql'), 'utf8'));
  const accounts = require('./accounts')(db);
  const games = require('./games')(db);
  const profiles = require('./profiles')(db);

  async function handle(request, response) {
    const host = request.headers.host;
    const port = request.socket.localPort;
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return response.writeHead(403).end();
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (!request.url.startsWith('/api/')) return serveFile(request, response);

    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, body) => response.writeHead(status).end(JSON.stringify(body));
    const state = () => {
      const user = accounts.session(request);
      const matches = games.list(user?.id ?? null);
      send(200, { user, matches, profile: user ? profiles.get(user.id) : null, ...games.inbox(user?.id) });
    };
    if (request.method === 'GET' && request.url === '/api/state') return state();
    if (request.method !== 'POST' || request.headers.origin !== 'http://' + host ||
        request.headers['content-type'] !== 'application/json') return send(403, { error: 'Invalid request.' });
    const data = await readBody(request);
    if (!data) return send(400, { error: 'Invalid input.' });

    const action = request.url.slice(5);
    if (action === 'login' || action === 'register') {
      const error = await accounts.signIn(data, action === 'register', request, response);
      return error ? send(400, { error }) : send(200, { ok: true });
    }
    if (action === 'logout') {
      accounts.signOut(request, response);
      return send(200, { ok: true });
    }
    const user = accounts.session(request);
    if (!user || user.id !== data.player) return send(401, { error: 'Your session changed. Please try again.' });
    // No other writer can take the last spot between the check and the insert.
    db.exec('BEGIN IMMEDIATE');
    let error;
    try {
      if (action === 'profile') error = profiles.save(user.id, data);
      else if (action === 'attendance') error = profiles.attendance(user.id, data);
      else error = games.change(user.id, action, data);
      db.exec(error ? 'ROLLBACK' : 'COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    if (error) return send(409, { error });
    state();
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => {
      console.error(err.message);
      if (!res.headersSent) res.writeHead(500);
      res.end(JSON.stringify({ error: 'Server error. Please try again.' }));
    });
  });
  server.on('close', () => db.close());
  return server;
}

if (require.main === module) {
  createServer().listen(4317, '127.0.0.1', () => console.log('MatchUp at http://127.0.0.1:4317'));
}
module.exports = createServer;
