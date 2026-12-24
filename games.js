const { randomUUID } = require('node:crypto');
const { sampleMatches, cityName, spotsLeft } = require('./matches');

function games(db) {
  const requests = require('./requests')(db);
  const members = db.prepare(`
    SELECT p.name, f.position, f.level, p.id = ? AS organizer
    FROM players p LEFT JOIN profiles f ON f.player=p.id
    WHERE p.id=? OR p.id IN (SELECT player FROM entries WHERE game=? AND kind='joined')
    ORDER BY organizer DESC, p.id`);
  const guests = db.prepare('SELECT slot, name, position, level FROM guests WHERE game=? ORDER BY slot');
  const storeGuest = db.prepare('INSERT OR REPLACE INTO guests (game,slot,name,position,level) VALUES (?,?,?,?,?)');

  function squad(game, player) {
    const accounts = members.all(player, player, game.id);
    const friends = guests.all(game.id);
    const count = game.players - accounts.length;
    for (let slot = 1; slot <= count; slot++) {
      accounts.push(friends.find(friend => friend.slot === slot) || { slot, name: '', position: '', level: '' });
    }
    return accounts;
  }
  const insert = db.prepare(`INSERT INTO games
    (id,organizer,venue,city,area,kickoff,size,initial,price,level,photo)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const upcoming = db.prepare(`
    SELECT id, venue, city, area, kickoff, size, price, level, photo,
      organizer IS NOT NULL AS requiresApproval,
      (SELECT status FROM join_requests WHERE game=games.id AND player=?) AS requestStatus,
      initial + (SELECT COUNT(*) FROM entries WHERE game=id AND kind='joined') AS players,
      organizer IS ? AND organizer IS NOT NULL AS host,
      EXISTS(SELECT 1 FROM entries WHERE game=id AND player=? AND kind='joined') AS joined,
      EXISTS(SELECT 1 FROM entries WHERE game=id AND player=? AND kind='saved') AS saved
    FROM games WHERE kickoff > ?`);

  function list(player) {
    const now = Date.now();
    // A replacement fixture has its own ID, so it never inherits yesterday's players.
    db.prepare(`DELETE FROM games WHERE organizer IS NULL AND kickoff <= ?
      AND NOT EXISTS (SELECT 1 FROM entries WHERE game = games.id AND kind = 'joined')`).run(now);
    const existing = new Set(db.prepare('SELECT venue FROM games WHERE organizer IS NULL AND kickoff > ?')
      .all(now).map(g => g.venue));
    sampleMatches(new Date(now)).forEach((g, index) => {
      if (!existing.has(g.venue)) {
        insert.run(g.id + '-' + randomUUID(), null, g.venue, g.city, g.area, g.kickoff,
          g.size, g.players, g.price, g.level, g.photo || index + 1);
      }
    });
    const matches = upcoming.all(player, player, player, player, now);
    for (const game of matches) {
      if (game.host) game.squad = squad(game, player);
    }
    return matches;
  }

  function create(player, data) {
    const { size, players, price, level, kickoff } = data;
    const valid = (value, max) => typeof value === 'string' && value.trim() && value.length <= max;
    const city = cityName(data.city);
    if (!city) return 'Choose a city from the list.';
    if (!valid(data.venue, 45) || !valid(data.area, 35))
      return 'Check the pitch and neighborhood.';
    if (!Number.isSafeInteger(kickoff) || kickoff <= Date.now() || kickoff > 8640000000000000)
      return 'Choose a future kickoff.';
    if (![5, 6, 7].includes(size) || !Number.isInteger(players) || players < 1 || players > size * 2 ||
        !Number.isInteger(price) || price < 0 || price > 999 ||
        !['Beginner', 'Intermediate', 'Advanced', 'All levels'].includes(level))
      return 'Check the format, player count, price and level.';
    insert.run(randomUUID(), player, data.venue.trim(), city, data.area.trim(), kickoff, size,
      players, price, level, null);
  }

  // Use the server's count and organizer, never the values from the browser.
  function change(player, action, data) {
    if (action === 'read') return requests.markRead(player, data.through);
    if (action === 'create') return create(player, data);
    const game = list(player).find(g => g.id === data.id);
    if (!game) return 'This match is no longer available.';
    if (action === 'guests') {
      if (!game.host) return 'Only the organizer can edit guests.';
      const count = game.squad.filter(p => p.slot).length;
      if (!count || !Array.isArray(data.guests) || data.guests.length !== count)
        return 'Check the number of guests.';
      for (const guest of data.guests) {
        if (typeof guest?.name !== 'string' || guest.name.length > 32 || /[\x00-\x1f]/.test(guest.name) ||
            !['', 'GK', 'DEF', 'MID', 'ATT'].includes(guest.position) ||
            !['', 'Beginner', 'Intermediate', 'Advanced'].includes(guest.level))
          return 'Check each guest’s name, position and skill level.';
      }
      data.guests.forEach((guest, i) =>
        storeGuest.run(game.id, i + 1, guest.name.trim(), guest.position, guest.level));
      return;
    }
    if (['request', 'withdraw', 'accept', 'decline'].includes(action)) {
      return requests.change(player, game, action, data.requestId);
    }
    if (action === 'cancel') {
      if (!game.host) return 'Only the organizer can cancel this match.';
      requests.cancelled(game);
      db.prepare('DELETE FROM games WHERE id=? AND organizer=?').run(game.id, player);
    } else if (action === 'join' || action === 'save') {
      if (action === 'join' && game.requiresApproval) return 'Request to join this match first.';
      if (action === 'join' && (game.host || game.joined || spotsLeft(game) <= 0))
        return 'You are already playing or the match is full.';
      db.prepare('INSERT OR IGNORE INTO entries VALUES (?,?,?)').run(game.id, player, action === 'join' ? 'joined' : 'saved');
    } else if (action === 'leave' || action === 'unsave') {
      db.prepare('DELETE FROM entries WHERE game=? AND player=? AND kind=?')
        .run(game.id, player, action === 'leave' ? 'joined' : 'saved');
    } else {
      return 'Unknown match action.';
    }
  }

  return { list, change, inbox: requests.inbox };
}

module.exports = games;
