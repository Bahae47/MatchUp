const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const createServer = require('../server');
const { DatabaseSync } = require('node:sqlite');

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
  for (const bad of [{players: 11}, {price: -1}, {kickoff: 0}, {size: 1}, {city: '123'}, {city: 'Unlisted Town'}, {city: ''}]) {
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

test('A player, their card and a bookmark survive a server restart', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchup-test-'));
  const file = path.join(dir, 'test.sqlite');
  const first = await start(t, file);
  const a = await first.register();
  const {id} = (await a.state()).matches.at(-1);
  await a.act('save', {id});
  await a.act('profile', details);
  await first.close();
  assert.equal(fs.readFileSync(file).includes(player.password), false);
  const second = await start(t, file);
  const data = await second.api('state', null, a.token);
  assert.equal(data.user.id, a.id);
  assert.equal(data.user.name, details.name);
  assert.equal(data.profile.city, 'Fès');
  assert.equal(data.profile.position, details.position);
  assert.ok(data.matches.some(m => m.saved && m.id === id));
  await second.close();
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});

const details = { name: 'Atlas Player', city: 'Fez', position: 'MID', level: 'Advanced', photo: null };

test('Profiles are private, validated and editable only by their owner', async t => {
  const { register, api } = await start(t);
  const a = await register();
  const b = await register({ ...player, name: 'Second', email: 'second@example.org' });
  assert.equal((await api('state')).profile, null);
  await api('profile', details, '', 401);
  await api('profile', { ...details, player: a.id }, b.token, 401);
  const result = await a.act('profile', details);
  assert.equal(result.user.name, details.name);
  assert.equal(result.profile.city, 'Fès');
  assert.equal(result.profile.position, 'MID');
  assert.equal(result.profile.level, 'Advanced');
  for (const bad of [{ name: ' ' }, { city: '123' }, { position: 'X' }, { level: 'Pro' },
    { photo: 'not an image' }, { photo: 'data:image/svg+xml;base64,AAA' }, { photo: 'A'.repeat(100001) }]) {
    await a.act('profile', { ...details, name: 'Should never save', ...bad }, 409);
  }
  assert.equal((await a.state()).user.name, details.name);
  assert.equal((await b.state()).user.name, 'Second');
  assert.deepEqual((await b.state()).profile, { photo: null, history: [] });
  const updated = await a.act('profile', { ...details, city: 'أزرو', position: 'GK' });
  assert.equal(updated.profile.city, 'Azrou');
  assert.equal(updated.profile.position, 'GK');
  await a.act('profile', { ...details, city: 'Unlisted Town' }, 409);
  assert.equal((await a.state()).profile.city, 'Azrou');
});

test('Only past games you joined or hosted can be marked played, once per player', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchup-history-'));
  const file = path.join(dir, 'history.sqlite');
  const { register, close } = await start(t, file);
  const a = await register();
  const b = await register({ ...player, name: 'Other', email: 'other@example.org' });
  const atlas = (await a.state()).matches.find(m => m.venue === 'Atlas Arena');
  const ref = { id: atlas.id, played: true };
  await a.act('join', ref);
  await b.act('save', ref);
  await a.act('attendance', ref, 409);
  const hosted = (await a.act('create', { venue: 'Test pitch', city: 'Fès', area: 'Agdal',
    kickoff: Date.now() + 3600000, size: 5, players: 1, price: 30, level: 'All levels' })).matches.find(m => m.host);
  await b.act('join', hosted);
  // Simulate kickoff in a temporary database without waiting for a real match.
  const db = new DatabaseSync(file);
  db.prepare('UPDATE games SET kickoff=? WHERE id IN (?,?)').run(Date.now() - 60000, atlas.id, hosted.id);
  db.close();
  const current = await a.state();
  assert.equal(current.profile.history.length, 2);
  assert.ok(current.profile.history.some(m => m.id === hosted.id && m.host));
  assert.ok(current.matches.some(m => m.venue === atlas.venue && m.id !== atlas.id && !m.joined));
  assert.equal((await b.state()).profile.history.length, 1);
  await a.act('attendance', { ...ref, played: 'yes' }, 409);
  await b.act('attendance', ref, 409);
  await a.act('attendance', ref);
  await a.act('attendance', ref);
  await a.act('attendance', { id: hosted.id, played: true });
  assert.equal((await a.state()).profile.history.filter(m => m.played).length, 2);
  assert.equal((await b.state()).profile.history[0].played, 0);
  await a.act('attendance', { ...ref, played: false });
  assert.equal((await a.state()).profile.history.filter(m => m.played).length, 1);
  await close();
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});
