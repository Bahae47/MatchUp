// Both forms and the server use this list. Add new locations here.
const cities = [
  'Agadir', 'Aïn Aouda', 'Aïn Harrouda', 'Aïn Taoujdate', 'Aït Melloul',
  'Al Hoceïma', 'Asilah', 'Azemmour', 'Azilal', 'Azrou', 'Béni Mellal',
  'Benslimane', 'Berkane', 'Berrechid', 'Biougra', 'Boujdour', 'Boulemane',
  'Bouskoura', 'Bouznika', 'Casablanca', 'Chefchaouen', 'Chichaoua',
  'Dakhla', 'Dar Bouazza', 'Demnate', 'Drargua', 'El Hajeb', 'El Jadida',
  'El Kelaâ des Sraghna', 'Erfoud', 'Errachidia', 'Essaouira',
  'Fès', 'Figuig', 'Fnideq', 'Fquih Ben Salah', 'Guelmim', 'Guercif',
  'Ifrane', 'Imzouren', 'Inezgane', 'Jerada', 'Kénitra', 'Khémisset',
  'Khénifra', 'Khouribga', 'Ksar El Kébir', 'Laâyoune', 'Larache',
  'Marrakech', 'Martil', 'M’diq', 'Médiouna', 'Meknès', 'Midelt',
  'Mohammedia', 'Moulay Bousselham', 'Nador', 'Ouarzazate', 'Ouazzane',
  'Oued Zem', 'Oujda', 'Oulad Teima', 'Rabat', 'Rissani', 'Safi',
  'Saïdia', 'Salé', 'Sefrou', 'Settat', 'Sidi Bennour', 'Sidi Ifni',
  'Sidi Kacem', 'Sidi Slimane', 'Skhirat', 'Smara', 'Souk El Arbaa',
  'Tangier', 'Tan-Tan', 'Taounate', 'Taourirt', 'Taroudant', 'Tata',
  'Taza', 'Témara', 'Tétouan', 'Tiflet', 'Tinghir', 'Tiznit', 'Youssoufia', 'Zagora'
].sort((a, b) => a.localeCompare(b, 'fr'));

function cityKey(name) {
  const key = name.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');
  if (key === 'tanger') return 'tangier';
  if (key === 'fez') return 'fes';
  if (key === 'casa') return 'casablanca';
  if (key === 'marrakesh') return 'marrakech';
  if (key === 'ازرو') return 'azrou';
  if (key === 'افران') return 'ifrane';
  return key;
}

const citiesByKey = new Map(cities.map(name => [cityKey(name), name]));

function cityName(input) {
  if (typeof input !== 'string' || input.length > 50) return '';
  return citiesByKey.get(cityKey(input)) || '';
}

// The profile form and join requests require the same three football details.
function profileProblem(profile) {
  if (!cityName(profile?.city)) return 'Choose a city from the list.';
  if (!['GK', 'DEF', 'MID', 'ATT'].includes(profile.position)) return 'Choose a position.';
  if (!['Beginner', 'Intermediate', 'Advanced'].includes(profile.level)) return 'Choose a skill level.';
  return '';
}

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

  const fesGames = [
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
  ].map(match => ({ ...match, city: 'Fès' }));

  const otherGames = [
    { id: 'casa', city: 'Casablanca', venue: 'Ocean Five', area: 'Aïn Diab', kickoff: kickoff(0, 19),
      size: 6, players: 8, price: 40, level: 'All levels', photo: 2 },
    { id: 'rabat', city: 'Rabat', venue: 'Capitale Foot', area: 'Agdal', kickoff: kickoff(0, 19, 30),
      size: 5, players: 9, price: 35, level: 'Beginner', photo: 3 },
    { id: 'marrakech', city: 'Marrakech', venue: 'Palmeraie Arena', area: 'Guéliz', kickoff: kickoff(0, 20, 30),
      size: 7, players: 11, price: 30, level: 'Intermediate', photo: 4 },
    { id: 'tangier', city: 'Tangier', venue: 'Strait Football Club', area: 'Malabata', kickoff: kickoff(0, 21),
      size: 5, players: 7, price: 30, level: 'Advanced', photo: 5 },
    { id: 'agadir', city: 'Agadir', venue: 'Souss Park', area: 'Talborjt', kickoff: kickoff(1, 10),
      size: 6, players: 10, price: 25, level: 'All levels', photo: 1 },
    { id: 'meknes', city: 'Meknès', venue: 'Ismailia Sport', area: 'Hamria', kickoff: kickoff(1, 15),
      size: 5, players: 6, price: 25, level: 'Beginner', photo: 4 },
    { id: 'oujda', city: 'Oujda', venue: 'Oriental Five', area: 'Al Qods', kickoff: kickoff(1, 17),
      size: 5, players: 8, price: 25, level: 'Intermediate', photo: 6 },
    { id: 'kenitra', city: 'Kénitra', venue: 'Sebou Park', area: 'Maâmora', kickoff: kickoff(1, 18),
      size: 7, players: 12, price: 30, level: 'All levels', photo: 3 },
    { id: 'tetouan', city: 'Tétouan', venue: 'Rif Arena', area: 'Wilaya', kickoff: kickoff(1, 20),
      size: 6, players: 9, price: 30, level: 'Advanced', photo: 2 },
    { id: 'casa-south', city: 'Casablanca', venue: 'Casa Football Park', area: 'Maârif', kickoff: kickoff(2, 11),
      size: 5, players: 7, price: 35, level: 'Intermediate', photo: 6 },
    { id: 'rabat-west', city: 'Rabat', venue: 'Atlantic Arena', area: 'Hay Riad', kickoff: kickoff(2, 16),
      size: 6, players: 10, price: 35, level: 'All levels', photo: 1 },
    { id: 'safi', city: 'Safi', venue: 'Coastal Five', area: 'Ville Nouvelle', kickoff: kickoff(2, 18),
      size: 5, players: 8, price: 25, level: 'Beginner', photo: 5 }
  ];
  return [...fesGames, ...otherGames];
}

function loadMatches(stored, now) {
  // Games saved before the Morocco update were all in Fès.
  const available = stored.filter(game => game.kickoff > now.getTime())
    .map(game => ({ ...game, city: game.city || 'Fès' }));
  const ids = new Set(available.map(game => game.id));
  const missing = sampleMatches(now).filter(game => !ids.has(game.id));
  return [...available, ...missing];
}

function inLocation(game, city, area) {
  return (!city || game.city === city) && (!area || game.area === area);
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
  module.exports = { sampleMatches, loadMatches, cities, cityName, profileProblem, inLocation, spotsLeft, joinMatch, leaveMatch };
}
