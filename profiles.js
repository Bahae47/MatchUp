const { cityName } = require('./matches');

// The browser sends a square crop, never the original file or its metadata.
function readPhoto(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 100000) return null;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded || bytes.length < 32 ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
  // Check the JPEG frame size before storing the thumbnail.
  let square = false;
  for (let i = 2; i + 9 < bytes.length; ) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length >= bytes.length) return null;
    if (marker === 0xda) return square ? bytes : null;
    if (marker === 0xc0 || marker === 0xc2) {
      if (square || length < 8 || bytes.readUInt16BE(i + 5) !== 224 || bytes.readUInt16BE(i + 7) !== 224) return null;
      square = true;
    } else if (![0xe0, 0xdb, 0xc4, 0xdd].includes(marker)) return null;
    i += length + 2;
  }
  return null;
}

function profiles(db) {
  const past = db.prepare(`
    SELECT id, venue, city, kickoff, size, organizer IS ? AS host,
      EXISTS (SELECT 1 FROM appearances WHERE game = games.id AND player = ?) AS played
    FROM games
    WHERE kickoff <= ? AND (organizer = ? OR EXISTS (
      SELECT 1 FROM entries WHERE game = games.id AND player = ? AND kind = 'joined'
    )) ORDER BY kickoff DESC`);

  function get(player) {
    const details = db.prepare('SELECT city, position, level, photo FROM profiles WHERE player = ?').get(player);
    return {
      ...details,
      photo: details?.photo ? Buffer.from(details.photo).toString('base64') : null,
      history: past.all(player, player, Date.now(), player, player)
    };
  }

  function save(player, data) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (name.length < 2 || name.length > 40) return 'Enter a player name with 2 to 40 characters.';
    if (typeof data.city !== 'string' || data.city.length > 50 || !/\p{L}/u.test(data.city))
      return 'Enter a city or town.';
    if (!['GK', 'DEF', 'MID', 'ATT'].includes(data.position)) return 'Choose a position.';
    if (!['Beginner', 'Intermediate', 'Advanced'].includes(data.level)) return 'Choose a skill level.';
    const photo = data.photo === null ? null : readPhoto(data.photo);
    if (data.photo !== null && !photo) return 'Choose a different photo.';
    db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, player);
    db.prepare(`INSERT INTO profiles (player,city,position,level,photo) VALUES (?,?,?,?,?)
      ON CONFLICT(player) DO UPDATE SET city=excluded.city, position=excluded.position,
        level=excluded.level, photo=excluded.photo`)
      .run(player, cityName(data.city), data.position, data.level, photo);
  }

  function attendance(player, data) {
    const eligible = past.all(player, player, Date.now(), player, player).some(g => g.id === data.id);
    if (!eligible || typeof data.played !== 'boolean') return 'Choose a past match you joined or hosted.';
    if (data.played) db.prepare('INSERT OR IGNORE INTO appearances (player,game) VALUES (?,?)').run(player, data.id);
    else db.prepare('DELETE FROM appearances WHERE player=? AND game=?').run(player, data.id);
  }

  return { get, save, attendance };
}

module.exports = profiles;
