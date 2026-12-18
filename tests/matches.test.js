const test = require('node:test');
const assert = require('node:assert/strict');
const { spotsLeft, joinMatch, leaveMatch, sampleMatches } = require('../matches.js');

test('A 5v5 game with 8 players has 2 open spots', () => {
  assert.equal(spotsLeft({size: 5, players: 8}), 2);
});

test('A player can take the final spot and leave it again', () => {
  const match = {size: 5, players: 9};
  assert.equal(joinMatch(match), true);
  assert.equal(spotsLeft(match), 0);
  assert.equal(leaveMatch(match), true);
  assert.equal(spotsLeft(match), 1);
});

test('A player cannot join twice or leave twice', () => {
  const match = {size: 6, players: 5};
  joinMatch(match);
  assert.equal(joinMatch(match), false);
  assert.equal(match.players, 6);
  leaveMatch(match);
  assert.equal(leaveMatch(match), false);
  assert.equal(match.players, 5);
});

test('A full match cannot accept a player', () => {
  const match = {size: 7, players: 14};
  assert.equal(joinMatch(match), false);
  assert.equal(match.players, 14);
});

test('The organizer already counts as a player', () => {
  assert.equal(joinMatch({size: 5, players: 1, host: true}), false);
});

test('New demo games have future kickoffs, even late at night', () => {
  for (const hour of [0, 17, 18, 23]) {
    const now = new Date(2026, 11, 31, hour, 59);
    for (const game of sampleMatches(now)) {
      assert.ok(game.kickoff > now.getTime());
      assert.ok(spotsLeft(game) > 0);
    }
  }
});
