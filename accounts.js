const { randomBytes, createHash, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);

const lifetime = 7 * 24 * 60 * 60;
const digest = token => createHash('sha256').update(token).digest('hex');
function readToken(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)matchup=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function cookie(value, seconds) {
  return 'matchup=' + value + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + seconds;
}

function accounts(db) {
  const attempts = [];
  let pending = 0;

  function session(request) {
    const token = readToken(request);
    if (!token) return null;
    return db.prepare('SELECT id, name FROM players JOIN sessions ON player = id WHERE digest = ? AND expires > ?')
      .get(digest(token), Date.now()) || null;
  }

  function signOut(request, response) {
    const token = readToken(request);
    if (token) db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest(token));
    response.setHeader('Set-Cookie', cookie('', 0));
  }

  async function signIn(input, registering, request, response) {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (registering && (name.length < 2 || name.length > 40)) return 'Enter a name with 2 to 40 characters.';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
    if (typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 128 ||
        !input.password.trim()) return 'Use a password with 12 to 128 characters.';

    // Limit work on this single-machine development server.
    while (attempts.length && attempts[0] < Date.now() - 60000) attempts.shift();
    if (attempts.length >= 20 || pending >= 2) return 'Too many attempts. Try again in a minute.';
    attempts.push(Date.now());
    const player = db.prepare('SELECT * FROM players WHERE email = ?').get(email);
    const salt = registering || !player ? randomBytes(16) : player.salt;
    let hash;
    pending++;
    try {
      hash = await derive(input.password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
    } finally {
      pending--;
    }

    let id;
    if (registering) {
      const result = db.prepare('INSERT INTO players (name,email,salt,password_hash) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING')
        .run(name, email, salt, hash);
      if (!result.changes) return 'That email is already registered. Try logging in.';
      id = result.lastInsertRowid;
    } else {
      if (!player || !timingSafeEqual(hash, player.password_hash)) return 'Incorrect email or password.';
      id = player.id;
    }

    // Only the browser gets the original token. Signing out invalidates it on the server.
    signOut(request, response);
    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), id, Date.now() + lifetime * 1000);
    response.setHeader('Set-Cookie', cookie(token, lifetime));
    return null;
  }

  return { session, signIn, signOut };
}

module.exports = accounts;
