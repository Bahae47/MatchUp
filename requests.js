const { spotsLeft, profileProblem } = require('./matches');

function requests(db) {
  const details = db.prepare('SELECT city, position, level FROM profiles WHERE player=?');
  const alert = db.prepare(`INSERT INTO notifications (player,venue,city,kickoff,outcome)
    VALUES (?,?,?,?,?)`);

  function inbox(player) {
    if (!player) return { applications: [], notifications: [] };

    // Resolve unanswered requests when the applicant next checks after kickoff.
    const expired = db.prepare(`SELECT r.id, venue, city, kickoff FROM join_requests r
      JOIN games g ON g.id=r.game WHERE r.player=? AND r.status='pending' AND kickoff<=?`)
      .all(player, Date.now());
    if (expired.length) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const game of expired) {
          const removed = db.prepare("DELETE FROM join_requests WHERE id=? AND status='pending'").run(game.id);
          if (removed.changes) alert.run(player, game.venue, game.city, game.kickoff, 'expired');
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }

    // Only a host can see a pending applicant's football details.
    const applications = db.prepare(`
      SELECT r.id AS requestId, r.game, p.name, f.city, f.position, f.level, f.photo,
        (SELECT COUNT(*) FROM appearances WHERE player=p.id) AS played
      FROM join_requests r JOIN games g ON g.id=r.game
      JOIN players p ON p.id=r.player LEFT JOIN profiles f ON f.player=p.id
      WHERE g.organizer=? AND g.kickoff>? AND r.status='pending'
      ORDER BY g.kickoff, r.id`).all(player, Date.now());
    for (const card of applications) {
      if (card.photo) card.photo = Buffer.from(card.photo).toString('base64');
    }
    const notifications = db.prepare(`
      SELECT id, venue, city, kickoff, outcome, seen FROM notifications
      WHERE player=? ORDER BY id DESC LIMIT 50`).all(player);
    return { applications, notifications };
  }

  function markRead(player, through) {
    if (!Number.isSafeInteger(through) || through < 1) return 'Invalid notification.';
    db.prepare('UPDATE notifications SET seen=1 WHERE player=? AND id<=?').run(player, through);
  }

  function change(player, game, action, requestId) {
    if (!game.requiresApproval) return 'This game uses instant joining.';
    if (action === 'request') {
      if (game.host || game.joined || game.requestStatus) return 'You have already joined or requested this game.';
      if (spotsLeft(game) <= 0) return 'This match is full.';
      if (profileProblem(details.get(player))) return 'Save your city, position and skill level before requesting a spot.';
      db.prepare('INSERT INTO join_requests (game,player) VALUES (?,?)').run(game.id, player);
      return;
    }
    if (action === 'withdraw') {
      if (game.requestStatus !== 'pending') return 'This request is no longer pending.';
      db.prepare('DELETE FROM join_requests WHERE game=? AND player=?').run(game.id, player);
      return;
    }
    if (!game.host) return 'Only the organizer can review requests.';
    if (!Number.isSafeInteger(requestId)) return 'Choose a request.';
    const request = db.prepare("SELECT player FROM join_requests WHERE id=? AND game=? AND status='pending'")
      .get(requestId, game.id);
    if (!request) return 'This request is no longer pending.';
    if (action === 'accept') {
      // Requests made before profiles were required may still be pending.
      if (profileProblem(details.get(request.player))) return 'Waiting for the player to complete their profile.';
      if (spotsLeft(game) <= 0) return 'This match is full. Wait for an opening or decline the request.';
      db.prepare("INSERT INTO entries (game,player,kind) VALUES (?,?,'joined')").run(game.id, request.player);
      db.prepare('DELETE FROM join_requests WHERE id=?').run(requestId);
    } else if (action === 'decline') {
      db.prepare("UPDATE join_requests SET status='declined' WHERE id=?").run(requestId);
    } else {
      return 'Unknown decision.';
    }
    alert.run(request.player, game.venue, game.city, game.kickoff, action === 'accept' ? 'accepted' : 'declined');
  }

  function cancelled(game) {
    const affected = db.prepare(`SELECT player FROM entries WHERE game=? AND kind='joined'
      UNION SELECT player FROM join_requests WHERE game=? AND status='pending'`).all(game.id, game.id);
    for (const {player} of affected) alert.run(player, game.venue, game.city, game.kickoff, 'cancelled');
  }

  return { inbox, markRead, change, cancelled };
}

module.exports = requests;
