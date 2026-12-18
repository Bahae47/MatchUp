// Each object describes one fictional game. "size" is the number per team.
function sampleMatches(now) {
  // Start with tomorrow if it is already too late for tonight's first game.
  const firstDay = now.getHours() >= 18 ? 1 : 0;
  function kickoff(days, hour, minute = 0) {
    const date = new Date(now);
    date.setDate(date.getDate() + firstDay + days);
    date.setHours(hour, minute, 0, 0);
    return date.getTime();
  }

  return [
    { id: "atlas", venue: "Atlas Arena", area: "Agdal", kickoff: kickoff(0, 18, 30),
      size: 5, players: 8, price: 30, level: "Intermediate" },
    { id: "saiss", venue: "Saïss Football Club", area: "Route d’Imouzzer", kickoff: kickoff(0, 20),
      size: 6, players: 9, price: 25, level: "All levels" },
    { id: "city", venue: "City Five", area: "Narjiss", kickoff: kickoff(0, 21, 30),
      size: 5, players: 9, price: 30, level: "Beginner" },
    { id: "park", venue: "Green Park", area: "Hay Al Amal", kickoff: kickoff(1, 16),
      size: 7, players: 10, price: 20, level: "All levels" },
    { id: "club", venue: "Medina Sport", area: "Fès El Bali", kickoff: kickoff(1, 19),
      size: 5, players: 6, price: 35, level: "Advanced" },
    { id: "champs", venue: "Champions Arena", area: "Zouagha", kickoff: kickoff(2, 20),
      size: 6, players: 10, price: 25, level: "Intermediate" }
  ];
}

function spotsLeft(match) {
  return match.size * 2 - match.players;
}

function joinMatch(match) {
  if (match.joined || match.host || spotsLeft(match) <= 0) return false;
  match.players += 1;
  match.joined = true;
  return true;
}

function leaveMatch(match) {
  if (!match.joined) return false;
  match.players -= 1;
  match.joined = false;
  return true;
}

// Let Node.js load these same functions for tests.
if (typeof module !== "undefined") {
  module.exports = { sampleMatches, spotsLeft, joinMatch, leaveMatch };
}
