const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const createServer = require('../server');

const player = { name: 'Player A', email: 'test@example.org', password: 'only for unit tests' };

async function start(t, file = ':memory:') {
  const server = createServer(file);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () => new Promise(resolve => server.close(resolve));
  t.after(async () => { if (server.listening) await close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function api(action, body, cookie = '', status = 200, source = origin) {
    const headers = { cookie, origin: source, 'content-type': 'application/json' };
    const response = await fetch(origin + '/api/' + action, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json();
    if (status !== null) assert.equal(response.status, status, data.error);
    return { ...data, status: response.status, cookie: response.headers.get('set-cookie') };
  }
  async function register(info = player) {
    const {cookie} = await api('register', info);
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const token = cookie.split(';')[0];
    const { user } = await api('state', null, token);
    assert.equal(user.name, info.name);
    return {
      token, id: user.id,
      state: () => api('state', null, token),
      act: (action, data, status) => api(action, { ...data, player: user.id }, token, status)
    };
  }
  return { origin, api, register, close };
}

test('Public pages allow browsing but keep the database and actions private', async t => {
  const { api, origin } = await start(t);
  const home = await fetch(origin);
  assert.match(await home.text(), /<html lang="en" data-accounts>/);
  for (const file of ['database/matchup.sqlite', 'database/local.sql', 'accounts.js', '.git/config']) {
    assert.equal((await fetch(origin + '/' + file)).status, 404);
  }
  const state = await api('state');
  assert.equal(state.user, null);
  assert.equal(state.matches.length, 18);
  for (const action of ['join','leave','save','unsave','create','cancel']) await api(action, {}, '', 401);
  await api('register', player, '', 403, 'https://example.org');
});

test('Register, reject duplicates and bad passwords, revoke logout and log back in', async t => {
  const { api, register } = await start(t);
  for (const bad of [{ name: ' ' }, { email: 'invalid' }, { password: 'short' }]) {
    await api('register', { ...player, ...bad }, '', 400);
  }
  const a = await register();
  assert.deepEqual((await a.state()).user, { name: player.name, id: a.id });
  const upper = { ...player, email: player.email.toUpperCase() };
  await api('register', upper, '', 400);
  await api('logout', {}, a.token);
  assert.equal((await a.state()).user, null);
  await a.act('save', {}, 401);
  await api('login', { ...player, password: 'a wrong password' }, '', 400);
  const { cookie } = await api('login', upper);
  assert.notEqual(cookie.split(';')[0], a.token);
  assert.equal((await api('state', null, cookie.split(';')[0])).user.id, a.id);
});

test('Games are shared, bookmarks are private and only the host can cancel', async t => {
  const { api, register } = await start(t);
  const a = await register();
  const b = await register({ ...player, name: 'Player B', email: 'b@example.org' });
  const data = { venue: 'First pitch', city: 'Fez', area: 'Agdal', price: 0, players: 2,
    size: 5, kickoff: Date.now() + 3600000, level: 'Beginner' };
  for (const bad of [{players: 11}, {price: -1}, {kickoff: 0}, {size: 1}, {city: '123'}]) {
    await a.act('create', { ...data, ...bad }, 409);
  }
  const game = (await a.act('create', data)).matches.find(m => m.host);
  assert.equal(game.city, 'Fès');
  const ref = { id: game.id };
  const find = state => state.matches.find(m => m.id === game.id);
  await a.act('join', ref, 409);
  await api('join', { ...ref, player: a.id }, b.token, 401);
  await b.act('cancel', ref, 409);
  const saved = find(await b.act('save', ref));
  assert.equal(saved.saved, 1);
  assert.equal(saved.host, 0);
  assert.equal(find(await b.act('join', ref)).joined, 1);
  await b.act('join', ref, 409);
  const host = find(await a.state());
  assert.equal(host.players, 3);
  assert.equal(host.saved, 0);
  assert.equal(host.joined, 0);
  assert.equal(find(await b.act('leave', ref)).players, 2);
  assert.equal(find(await b.act('unsave', ref)).saved, 0);
  await a.act('cancel', ref);
  assert.equal(find(await b.state()), undefined);
});

test('Exactly one player gets the last place', async t => {
  const { register } = await start(t);
  const a = await register();
  const b = await register({ ...player, name: 'Player B', email: 'b@example.org' });
  const last = (await a.state()).matches.find(m => m.venue === 'City Five');
  const results = await Promise.all([a,b].map(p => p.act('join', { id: last.id }, null)));
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  assert.equal((await b.state()).matches.find(m => m.id === last.id).players, 10);
});

test('Player and bookmark survive a server restart', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchup-test-'));
  const file = path.join(dir, 'test.sqlite');
  const first = await start(t, file);
  const a = await first.register();
  const {id} = (await a.state()).matches.at(-1);
  await a.act('save', {id});
  await first.close();
  assert.equal(fs.readFileSync(file).includes(player.password), false);
  const second = await start(t, file);
  const data = await second.api('state', null, a.token);
  assert.equal(data.user.id, a.id);
  assert.ok(data.matches.some(m => m.saved && m.id === id));
  await second.close();
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});
