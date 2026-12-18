// 1. Keep upcoming matches and fill in the demo games for Morocco.
const $ = selector => document.querySelector(selector);
const storageKey = 'matchup.demo.v1';
let page = 'all';
let matches = [];
let canSave = true;

try {
  matches = JSON.parse(localStorage.getItem(storageKey)) || [];
} catch {
  canSave = false;
}
matches = loadMatches(matches, new Date());

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(matches));
  } catch {
    canSave = false;
  }
  if (!canSave) $('footer').textContent = 'Local demo · Storage unavailable. Changes last until you refresh.';
}

function daysUntil(time) {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const target = new Date(time);
  target.setHours(0, 0, 0, 0);
  return Math.round((target - midnight) / 86400000);
}

function visible(match) {
  if (match.kickoff <= Date.now()) return false;
  if (page === 'mine' && !match.host && !match.joined) return false;
  if (page === 'saved' && !match.saved) return false;
  if (!inLocation(match, $('#city').value, $('#area').value)) return false;
  if ($('#skill').value && match.level !== $('#skill').value) return false;
  if ($('#format').value && match.size !== Number($('#format').value)) return false;
  const day = $('#day').value;
  if (day === 'week') return daysUntil(match.kickoff) < 7;
  return day === '' || daysUntil(match.kickoff) === Number(day);
}

// The demo uses an illustration of a pitch for each venue.
function pitchNumber(match) {
  if (Number.isInteger(match.photo) && match.photo >= 1 && match.photo <= 6) return match.photo;
  const venues = ['atlas', 'saiss', 'city', 'park', 'club', 'champs'];
  const index = venues.indexOf(match.id);
  return index >= 0 ? index + 1 : (match.venue.length % 6) + 1;
}

// 2. Build a card. User-entered names go into textContent, so they stay plain text.
function createCard(match) {
  const card = document.createElement('article');
  const date = new Date(match.kickoff);
  const day = ['Today', 'Tomorrow'][daysUntil(date)] ||
    date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const free = spotsLeft(match);
  const label = match.host ? 'Cancel match' : match.joined ? 'Leave match' : free ? 'Join match' : 'Full';
  const active = match.host || match.joined;
  card.innerHTML = `
    <div class="photo pitch-${pitchNumber(match)}">
      <div class="time"><i data-icon="Clock3"></i>${day} · ${time}</div>
      <button class="icon bookmark" aria-pressed="${!!match.saved}"><i data-icon="Bookmark"></i></button>
    </div>
    <div class="info">
      <div class="row title">
        <h3></h3>
        <strong class="price">${match.price ? Number(match.price) + ' MAD' : 'Free'}</strong>
      </div>
      <div class="place"><i data-icon="MapPin"></i><span></span></div>
      <div class="meta">
        <span><i data-icon="Users"></i>${Number(match.size)}v${Number(match.size)}</span>
        <span><i data-icon="ChartNoAxesColumn"></i><span class="level"></span></span>
      </div>
    </div>
    <div class="booking">
      <div class="row count">
        <span><b>${Number(match.players)}/${match.size * 2}</b> players</span>
        <span class="spots ${free === 1 ? 'last' : ''}">${free === 0 ? 'Full' : free === 1 ? '1 spot left' : free + ' spots left'}</span>
      </div>
      <div class="meter" aria-hidden="true">${'<span></span>'.repeat(match.players)}${'<i></i>'.repeat(free)}</div>
      <button class="action ${active ? 'active' : ''}" ${!active && !free ? 'disabled' : ''}>
        ${label} ${active || !free ? '' : '<i data-icon="ArrowRight"></i>'}
      </button>
    </div>`;
  card.querySelector('h3').textContent = match.venue;
  card.querySelector('.level').textContent = match.level;
  card.querySelector('.place span').textContent = match.city + ' · ' + match.area;
  const bookmark = card.querySelector('.bookmark');
  bookmark.setAttribute('aria-label', 'Save ' + match.venue);
  bookmark.onclick = () => {
    match.saved = !match.saved;
    update(match.saved ? 'Match saved' : 'Removed from saved');
  };
  card.querySelector('.action').onclick = () => {
    if (match.kickoff <= Date.now()) return render();
    if (match.host) {
      const dialog = $('#cancelDialog');
      dialog.returnValue = '';
      dialog.onclose = () => {
        if (dialog.returnValue !== 'delete') return;
        matches = matches.filter(game => game !== match);
        update('Match cancelled');
      };
      dialog.showModal();
    } else if (match.joined) {
      leaveMatch(match);
      update('You left ' + match.venue);
    } else if (joinMatch(match)) {
      update('You joined ' + match.venue + ' · Demo only');
    }
  };
  return card;
}

function sortedNames(names) {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'fr'));
}

function fillSelect(select, label, names) {
  const previous = select.value;
  select.replaceChildren(new Option(label, ''));
  for (const name of names) select.add(new Option(name, name));
  if (names.includes(previous)) select.value = previous;
}

function updateAreas() {
  const city = $('#city').value;
  const localGames = matches.filter(game => game.city === city && game.kickoff > Date.now());
  const areas = sortedNames(localGames.map(game => game.area));
  fillSelect($('#area'), 'All neighborhoods', areas);
  $('#localFilter').hidden = areas.length < 2;
  if (areas.length < 2) $('#area').value = '';
  // Keep the headline readable even for long town names.
  $('#destination').textContent = city && city.length <= 12 ? city + '.' : 'Morocco.';
}

function updateLocations() {
  const activeCities = sortedNames(matches.filter(m => m.kickoff > Date.now()).map(m => m.city));
  fillSelect($('#city'), 'All Morocco', activeCities);
  const suggestions = sortedNames([...citySuggestions, ...activeCities]);
  $('#cities').replaceChildren(...suggestions.map(city => new Option(city, city)));
  updateAreas();
}

function sortGames(a, b) {
  const mode = $('#order').value;
  if (mode === 'price' && a.price !== b.price) return a.price - b.price;
  if (mode === 'spots' && spotsLeft(a) !== spotsLeft(b)) return spotsLeft(b) - spotsLeft(a);
  return a.kickoff - b.kickoff;
}

function render() {
  $('#sectionTitle').textContent = {all: 'Upcoming matches', mine: 'My matches', saved: 'Saved matches'}[page];
  document.querySelectorAll('[data-page]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.page === page));
  });
  const results = matches.filter(visible).sort(sortGames);
  const filtered = $('#city').value || $('#area').value || $('#day').value || $('#format').value || $('#skill').value;
  $('#total').textContent = results.length;
  $('#clear').hidden = !filtered;
  $('#cards').replaceChildren(...results.map(createCard));
  if (!results.length) {
    const hint = filtered ? 'No matches fit these filters.' :
      page === 'mine' ? 'Join or create a match to see it here.' :
      page === 'saved' ? 'Use the bookmark on a match to save it here.' : 'No upcoming matches.';
    $('#cards').innerHTML = `<div class="empty">${hint}<button>${filtered ? 'Clear filters' : 'Find matches'}</button></div>`;
    $('.empty button').onclick = () => showPage(filtered ? page : 'all');
  }
  paintIcons();
}

let timer;
function update(message) {
  save();
  updateLocations();
  render();
  $('#feedback').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => $('#feedback').textContent = '', 2600);
}

function showPage(name) {
  page = name;
  $('#search').reset();
  $('#area').value = '';
  updateAreas();
  $('.hero').hidden = name !== 'all';
  render();
}

// 3. Connect the buttons and form to the actions above.
document.querySelectorAll('[data-page]').forEach(button => {
  button.onclick = () => showPage(button.dataset.page);
});
for (const id of ['#day', '#format', '#area', '#skill', '#order']) $(id).onchange = render;
$('#city').onchange = () => {
  $('#area').value = '';
  updateAreas();
  render();
};
$('#clear').onclick = () => showPage(page);
$('#search').onsubmit = event => {
  event.preventDefault();
  render();
  $('#sectionTitle').focus({preventScroll: true});
  $('#results').scrollIntoView({block: 'start'});
};

function setView(mode) {
  $('#cards').classList.toggle('list', mode === 'list');
  $('#grid').setAttribute('aria-pressed', String(mode === 'grid'));
  $('#list').setAttribute('aria-pressed', String(mode === 'list'));
}
$('#list').onclick = () => setView('list');
$('#grid').onclick = () => setView('grid');

const form = $('#newMatch');
const fields = form.elements;
$('#create').onclick = () => {
  form.reset();
  fields.city.value = $('#city').value;
  fields.area.value = $('#area').value;
  fields.city.setCustomValidity('');
  fields.players.max = 10;
  fields.kickoff.setCustomValidity('');
  $('#editor').showModal();
};
$('#close').onclick = () => $('#editor').close();
fields.size.onchange = () => fields.players.max = 2 * fields.size.value;
fields.kickoff.oninput = () => fields.kickoff.setCustomValidity('');
fields.city.oninput = () => fields.city.setCustomValidity('');
form.onsubmit = event => {
  event.preventDefault();
  const city = cityName(fields.city.value, matches.map(game => game.city));
  if (!/\p{L}/u.test(city)) {
    fields.city.setCustomValidity('Enter a city or town name.');
    fields.city.reportValidity();
    return;
  }
  const kickoff = new Date(fields.kickoff.value).getTime();
  if (kickoff <= Date.now()) {
    fields.kickoff.setCustomValidity('Choose a future time.');
    fields.kickoff.reportValidity();
    return;
  }
  matches.push({
    id: 'local-' + Date.now(), host: true, kickoff, city,
    venue: fields.venue.value.trim(), area: fields.area.value.trim(),
    price: Number(fields.price.value), size: Number(fields.size.value),
    players: Number(fields.players.value), level: fields.level.value
  });
  $('#editor').close();
  showPage('mine');
  update('Match created on this device');
  $('#results').scrollIntoView({block: 'start'});
};

save();
updateLocations();
render();
window.addEventListener('focus', () => {
  updateLocations();
  render();
});

