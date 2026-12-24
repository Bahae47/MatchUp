const { test } = require('node:test');
const assert = require('node:assert/strict');
const balance = require('../teams');

test('Every confirmed player appears once and team sizes differ by at most one', () => {
  for (let n = 1; n <= 14; n++) {
    const players = Array.from({length: n}, (_, slot) => ({slot, name: 'Guest'}));
    const [green, blue] = balance(players);
    assert.equal(green.length, Math.ceil(n / 2));
    assert.equal(blue.length, Math.floor(n / 2));
    assert.deepEqual(new Set([...green, ...blue]), new Set(players));
    assert.deepEqual(balance(players), [green, blue]);
  }
});

test('Keepers split, equal skill totals and matching outfield positions when possible', () => {
  const players = ['GK','DEF','DEF','MID','ATT'].flatMap(position =>
    ['Beginner', 'Advanced'].map(level => ({ position, level })));
  players[0].level = players[1].level = 'Intermediate';
  for (const team of balance(players)) {
    assert.deepEqual(team.map(p => p.position).sort(), ['ATT','DEF','DEF','GK','MID']);
    assert.equal(team.filter(p => p.level === 'Advanced').length, 2);
  }
});

test('Skill is balanced even when doing so splits identical roles unevenly', () => {
  const players = ['Beginner','Advanced','Intermediate',''].map((level, i) =>
    ({ level, position: i < 2 ? 'DEF' : 'ATT' }));
  const [first] = balance(players);
  assert.deepEqual(first, players.slice(0, 2));
});

test('Two keepers stay apart even if pairing them would give equal skill totals', () => {
  const players = ['Beginner','Advanced','Intermediate','Intermediate'].map((level, i) =>
    ({ level, position: i < 2 ? 'GK' : 'MID' }));
  for (const team of balance(players)) assert.equal(team.filter(p => p.position === 'GK').length, 1);
});
