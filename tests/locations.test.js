const test = require('node:test');
const assert = require('node:assert/strict');
const { sampleMatches, loadMatches, inLocation, cityName, cities } = require('../matches.js');

const now = new Date(2026, 11, 18, 14, 0);
const games = sampleMatches(now);

test('All Morocco shows 18 unique games in 11 cities', () => {
  assert.equal(games.length, 18);
  assert.equal(new Set(games.map(m => m.id)).size, games.length);
  assert.equal(new Set(games.map(m => m.city)).size, 11);
  assert.ok(games.every(m => m.city && inLocation(m, '', '')));
});

test('Agdal in Rabat is distinct from Agdal in Fès', () => {
  const find = city => games.filter(m => inLocation(m, city, 'Agdal')).map(m => m.id);
  assert.deepEqual(find('Fès'), ['atlas']);
  assert.deepEqual(find('Rabat'), ['rabat']);
  assert.equal(games.filter(m => inLocation(m, 'Fès', '')).length, 6);
});

test('Existing demo games retain their saved state, player count and city', () => {
  const old = { ...games[0], saved: true, joined: true, players: 9 };
  delete old.city;
  const custom = { ...old, id: 'local-1', host: true, joined: false };
  const refreshed = loadMatches([old, custom], now);
  assert.equal(refreshed.length, 19);
  assert.deepEqual(refreshed[0], { ...old, city: 'Fès' });
  assert.deepEqual(refreshed[1], { ...custom, city: 'Fès' });
  assert.deepEqual(loadMatches(refreshed, now), refreshed);
});

test('Accents, alternate spellings and spacing do not split the same city', () => {
  assert.equal(cityName(' fes '), 'Fès');
  assert.equal(cityName('MEKNES'), 'Meknès');
  assert.equal(cityName('Tanger'), 'Tangier');
  assert.equal(cityName('Marrakesh'), 'Marrakech');
  assert.equal(cityName('casa'), 'Casablanca');
  assert.equal(cityName('ait   melloul'), 'Aït Melloul');
  assert.equal(cityName('إفران'), 'Ifrane');
});

test('The city list is sorted, unique and covers all sample games', () => {
  assert.deepEqual(cities, [...new Set(cities)].sort((a, b) => a.localeCompare(b, 'fr')));
  for (const city of cities) assert.equal(cityName(city), city);
  for (const game of games) assert.ok(cities.includes(game.city));
  assert.equal(cityName('  Bouskoura '), 'Bouskoura');
});

test('Only listed cities can be selected, even with old custom matches', () => {
  const city = 'Unlisted Town';
  const custom = { ...games[0], city, id: 'local-2', host: true };
  assert.ok(inLocation(loadMatches([custom], now)[0], city, ''));
  for (const unknown of [city, '', '   ', null, 123, ['Fès'], 'All Morocco']) {
    assert.equal(cityName(unknown), '');
  }
  assert.ok(!inLocation(custom, 'Casablanca', ''));
});
