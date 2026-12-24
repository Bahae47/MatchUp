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
  assert.equal((await fetch(origin + '/teams.js')).status, 200);
  for (const action of ['join','leave','save','unsave','create','cancel','request','withdraw','accept','decline','read','guests']) {
    await api(action, {}, '', 401);
  }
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
  await b.act('join', ref, 409);
  await b.act('profile', { ...details, name: 'Player B', position: 'DEF' });
  const pending = find(await b.act('request', ref));
  assert.equal(pending.requestStatus, 'pending');
  assert.equal(pending.players, 2);
  const [applicant] = (await a.state()).applications;
  assert.equal(applicant.name, 'Player B');
  await a.act('accept', { ...ref, requestId: applicant.requestId });
  assert.equal(find(await b.state()).joined, 1);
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
  await b.act('profile', details);
  await b.act('request', { id: hosted.id });
  await a.act('accept', { id: hosted.id, requestId: (await a.state()).applications[0].requestId });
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

const fixture = { venue: 'Derby', city: 'Fès', area: 'Agdal', size: 5, players: 9, price: 25, level: 'All levels' };
const kickoff = () => Date.now() + 3600000;
async function group(t, file) {
  const server = await start(t, file);
  const host = await server.register();
  const b = await server.register({ ...player, name: 'Player B', email: 'b@example.org' });
  const c = await server.register({ ...player, name: 'Player C', email: 'c@example.org' });
  await b.act('profile', { ...details, name: 'Player B', position: 'DEF' });
  await c.act('profile', { ...details, name: 'Player C', position: 'GK' });
  const { matches } = await host.act('create', { ...fixture, kickoff: kickoff() });
  const id = matches.find(m => m.host).id;
  return { ...server, host, b, c, id, find: state => state.matches.find(m => m.id === id) };
}

test('Requests require a saved city, position and level, but no photo', async t => {
  const { register } = await start(t);
  const host = await register();
  const guest = await register({ ...player, email: 'new@example.org' });
  const { matches } = await host.act('create', { ...fixture, kickoff: kickoff() });
  const { id } = matches.find(game => game.host);
  for (const field of ['city', 'position', 'level']) {
    await guest.act('profile', { ...details, [field]: '' }, 409);
    const result = await guest.act('request', { id, ...details }, 409);
    assert.match(result.error, /city, position and skill level/);
  }
  assert.deepEqual((await host.state()).applications, []);
  await guest.act('profile', { ...details, position: 'DEF' });
  await guest.act('request', { id, position: 'ATT' });
  const [card] = (await host.state()).applications;
  assert.equal(card.position, 'DEF');
  assert.equal(card.photo, null);
  await guest.act('profile', { ...details, city: 'Rabat', position: 'GK' });
  const [updated] = (await host.state()).applications;
  assert.deepEqual(updated, { ...card, city: 'Rabat', position: 'GK' });
});

test('Older pending requests can be accepted once the player completes their card', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchup-card-'));
  const file = path.join(dir, 'test.sqlite');
  const { host, b, id, close } = await group(t, file);
  await b.act('request', { id });
  const db = new DatabaseSync(file);
  db.prepare('DELETE FROM profiles WHERE player=?').run(b.id);
  db.close();
  const [card] = (await host.state()).applications;
  const decision = { id, requestId: card.requestId };
  await host.act('accept', decision, 409);
  await b.act('profile', details);
  await host.act('accept', decision);
  assert.deepEqual((await host.state()).applications, []);
  await close();
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});

test('Only the organizer can plan teams, using confirmed accounts and pre-counted friends', async t => {
  const { host, b, c, id, find, api } = await group(t);
  await c.act('save', { id });
  await b.act('request', { id });
  const pending = await host.state();
  assert.equal(find(pending).squad.length, 9);
  assert.equal(find(pending).squad[0].organizer, 1);
  assert.equal(find(pending).squad.filter(p => p.slot).length, 8);
  const guests = Array.from({length: 8}, (_, i) => ({ name: 'Friend ' + i, position: 'MID', level: 'Beginner' }));
  await c.act('guests', { id, guests }, 409);
  await host.act('guests', { id, guests: guests.slice(1) }, 409);
  for (const bad of [null, { ...guests[0], name: 'x'.repeat(33) }, { ...guests[0], position: 'X' },
    { ...guests[0], level: 'X' }]) {
    await host.act('guests', { id, guests: [...guests.slice(0,7), bad] }, 409);
  }
  assert.equal(find(await host.state()).squad[1].name, '');
  await host.act('guests', { id, guests });
  const confirmed = find(await host.act('accept', { id, requestId: pending.applications[0].requestId }));
  assert.equal(confirmed.players, 10);
  assert.equal(confirmed.squad.length, 10);
  assert.deepEqual(confirmed.squad[1], { name: 'Player B', position: 'DEF', level: 'Advanced', organizer: 0 });
  assert.deepEqual(confirmed.squad[2], { ...guests[0], slot: 1 });
  for (const state of [await b.state(), await c.state(), await api('state')]) {
    assert.equal(Object.hasOwn(find(state), 'squad'), false);
  }
  await b.act('guests', { id, guests }, 409);
  await b.act('leave', { id });
  assert.deepEqual(find(await host.state()).squad.slice(1), confirmed.squad.slice(2));
  await host.act('cancel', { id });
  assert.equal(find(await host.state()), undefined);
});

test('Only the host sees a pending card and can decide that specific request', async t => {
  const { host, b, c, id, find, api } = await group(t);
  await b.act('profile', details);
  await host.act('request', { id }, 409);
  await b.act('request', { id });
  await b.act('request', { id }, 409);
  assert.equal(find(await c.state()).requestStatus, null);
  assert.deepEqual((await c.state()).applications, []);
  assert.deepEqual((await api('state')).applications, []);
  const [card] = (await host.state()).applications;
  assert.deepEqual(card, { requestId: card.requestId, game: id, name: details.name, city: 'Fès',
    position: 'MID', level: 'Advanced', photo: null, played: 0 });
  const choice = { id, requestId: card.requestId };
  await c.act('accept', choice, 409);
  await b.act('decline', choice, 409);
  await c.act('withdraw', { id }, 409);
  const other = (await host.act('create', { ...fixture, kickoff: kickoff() })).matches.find(m => m.host && m.id !== id);
  await host.act('accept', { ...choice, id: other.id }, 409);
  await b.act('withdraw', { id });
  assert.deepEqual((await host.state()).applications, []);
  await b.act('request', { id });
  await host.act('accept', choice, 409);
  const requestId = (await host.state()).applications[0].requestId;
  await host.act('decline', { id, requestId });
  await host.act('accept', { id, requestId }, 409);
  assert.equal(find(await b.state()).requestStatus, 'declined');
  assert.equal(find(await b.state()).players, 9);
  await b.act('request', { id }, 409);
  const [notice] = (await b.state()).notifications;
  assert.equal(notice.outcome, 'declined');
  assert.equal(notice.seen, 0);
  await c.act('read', { through: notice.id });
  assert.equal((await b.state()).notifications[0].seen, 0);
  assert.equal((await b.act('read', { through: notice.id })).notifications[0].seen, 1);
});

test('Competing approvals cannot overbook. A player leaving frees the place', async t => {
  const { host, b, c, id, find } = await group(t);
  await b.act('request', { id });
  await c.act('request', { id });
  const { applications } = await host.state();
  const decisions = await Promise.all(applications.map(r => host.act('accept', { id, requestId: r.requestId }, null)));
  assert.deepEqual(decisions.map(d => d.status).sort(), [200,409]);
  const [accepted, waiting] = find(await b.state()).joined ? [b,c] : [c,b];
  assert.equal(find(await accepted.state()).players, 10);
  assert.equal((await accepted.state()).notifications[0].outcome, 'accepted');
  assert.equal(find(await waiting.state()).requestStatus, 'pending');
  await accepted.act('withdraw', { id }, 409);
  await accepted.act('leave', { id });
  const [left] = (await host.state()).applications;
  await host.act('accept', { id, requestId: left.requestId });
  assert.equal(find(await waiting.state()).joined, 1);
  assert.equal(find(await waiting.state()).players, 10);
  await accepted.act('request', { id }, 409);
});

test('Cancelling alerts confirmed and pending players and removes the applications', async t => {
  const { host, b, c, id } = await group(t);
  await b.act('request', { id });
  await c.act('request', { id });
  const [first] = (await host.state()).applications;
  await host.act('accept', { id, requestId: first.requestId });
  await host.act('cancel', { id });
  assert.deepEqual((await host.state()).applications, []);
  for (const account of [b,c]) assert.equal((await account.state()).notifications[0].outcome, 'cancelled');
  assert.deepEqual((await host.state()).notifications, []);
});

test('Pending requests survive restart, expire once at kickoff and never count as attendance', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchup-requests-'));
  const file = path.join(dir, 'test.sqlite');
  const { host, b, id, close } = await group(t, file);
  await b.act('request', { id });
  await close();
  const next = await start(t, file);
  const state = token => next.api('state', null, token);
  const [card] = (await state(host.token)).applications;
  assert.equal(card.game, id);
  const db = new DatabaseSync(file);
  db.prepare('UPDATE games SET kickoff=? WHERE id=?').run(Date.now() - 1000, id);
  db.close();
  await next.api('accept', { player: host.id, id, requestId: card.requestId }, host.token, 409);
  assert.equal((await state(b.token)).notifications[0].outcome, 'expired');
  assert.equal((await state(b.token)).notifications.length, 1);
  assert.deepEqual((await state(b.token)).profile.history, []);
  assert.deepEqual((await state(host.token)).applications, []);
  await next.close();
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});
