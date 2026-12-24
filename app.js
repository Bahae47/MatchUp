// 1. Keep upcoming matches and fill in the demo games for Morocco.
const $ = selector => document.querySelector(selector);
const storageKey = 'matchup.demo.v1';
let page = 'all';
let matches = [];
let canSave = true;
const online = document.documentElement.hasAttribute('data-accounts');
let user = null;

if (!online) {
  try {
    matches = JSON.parse(localStorage.getItem(storageKey)) || [];
  } catch {
    canSave = false;
  }
  matches = loadMatches(matches, new Date());
}

function save() {
  if (online) return;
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
  if (page === 'mine' && !match.host && !match.joined && match.requestStatus !== 'pending') return false;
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
  const pending = match.requestStatus === 'pending';
  const declined = match.requestStatus === 'declined';
  const label = match.host ? 'Cancel match' : match.joined ? 'Leave match' :
    pending ? 'Pending · Withdraw' : declined ? 'Request declined' : !free ? 'Full' :
    match.requiresApproval ? 'Request to join' : 'Join match';
  const active = match.host || match.joined;
  const disabled = declined || (!active && !pending && !free);
  const reviewing = online && match.host;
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
      ${reviewing ? '<button class="reviewRequests"></button><button class="action balance"><i data-icon="Shirt"></i>Balance teams</button>' : ''}
      <button class="action matchAction ${active ? 'active' : pending ? 'pending' : ''}" ${disabled ? 'disabled' : ''}>
        ${label} ${active || pending || disabled ? '' : '<i data-icon="ArrowRight"></i>'}
      </button>
    </div>`;
  card.querySelector('h3').textContent = match.venue;
  card.querySelector('.level').textContent = match.level;
  card.querySelector('.place span').textContent = match.city + ' · ' + match.area;
  if (reviewing) {
    const review = card.querySelector('.reviewRequests');
    const count = inbox.count(match.id);
    review.textContent = count ? 'Review requests (' + count + ')' : 'View requests';
    review.onclick = () => inbox.open('review', match.id);
    card.querySelector('.balance').onclick = () => teamPlanner.open(match.id);
  }
  const bookmark = card.querySelector('.bookmark');
  bookmark.setAttribute('aria-label', 'Save ' + match.venue);
  bookmark.onclick = () => {
    if (online) return requirePlayer(() => changeMatch(match.saved ? 'unsave' : 'save', match,
      match.saved ? 'Removed from saved' : 'Match saved'));
    match.saved = !match.saved;
    update(match.saved ? 'Match saved' : 'Removed from saved');
  };
  card.querySelector('.matchAction').onclick = () => {
    if (match.kickoff <= Date.now()) return render();
    if (pending) return changeMatch('withdraw', match, 'Request withdrawn');
    if (match.requiresApproval && !active && !disabled) return requirePlayer(() => inbox.ask(match.id));
    if (online && !match.host) return requirePlayer(() => changeMatch(match.joined ? 'leave' : 'join',
      match, (match.joined ? 'You left ' : 'You joined ') + match.venue));
    if (match.host) {
      const dialog = $('#cancelDialog');
      dialog.returnValue = '';
      dialog.onclose = () => {
        if (dialog.returnValue !== 'delete') return;
        if (online) return changeMatch('cancel', match, 'Match cancelled');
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
  notify(message);
}

function notify(message) {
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
  button.onclick = () => button.dataset.page === 'all' ? showPage('all') : requirePlayer(() => showPage(button.dataset.page));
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
fillSelect(fields.city, 'Choose a city', cities);
fillSelect($('#profileCity'), 'Choose a city', cities);
$('#create').onclick = () => requirePlayer(() => {
  form.reset();
  $('#editorError').textContent = '';
  fields.city.value = cityName($('#city').value);
  fields.area.value = $('#area').value;
  fields.city.setCustomValidity('');
  fields.players.max = 10;
  fields.kickoff.setCustomValidity('');
  $('#editor').showModal();
});
$('#close').onclick = () => $('#editor').close();
fields.size.onchange = () => fields.players.max = 2 * fields.size.value;
fields.kickoff.oninput = () => fields.kickoff.setCustomValidity('');
fields.city.oninput = () => fields.city.setCustomValidity('');
form.onsubmit = event => {
  event.preventDefault();
  const city = cityName(fields.city.value);
  if (!city) {
    fields.city.setCustomValidity('Choose a city from the list.');
    fields.city.reportValidity();
    return;
  }
  const kickoff = new Date(fields.kickoff.value).getTime();
  if (kickoff <= Date.now()) {
    fields.kickoff.setCustomValidity('Choose a future time.');
    fields.kickoff.reportValidity();
    return;
  }
  const game = {
    kickoff, city,
    venue: fields.venue.value.trim(), area: fields.area.value.trim(),
    price: Number(fields.price.value), size: Number(fields.size.value),
    players: Number(fields.players.value), level: fields.level.value
  };
  if (online) return changeMatch('create', game, 'Match created');
  matches.push({ ...game, id: 'local-' + Date.now(), host: true });
  $('#editor').close();
  showPage('mine');
  update('Match created on this device');
  $('#results').scrollIntoView({block: 'start'});
};

// 4. The server identifies the player from an HttpOnly cookie.
const auth = $('#auth');
const credentials = $('#credentials');
let registering = false;
let afterLogin = null;
let busy = false;
let revision = 0;
let lastState;

async function api(action, data) {
  let response;
  try {
    response = await fetch('/api/' + action, data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    } : {});
  } catch {
    throw new Error('Cannot reach MatchUp. Start the server and try again.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Please try again.');
  return result;
}

function applyState(state) {
  lastState = JSON.stringify(state);
  const switched = user?.id !== state.user?.id;
  user = state.user;
  matches = state.matches;
  const button = $('#account');
  button.classList.toggle('player', !!user);
  playerCard.sync(state, switched);
  inbox.sync(state, switched);
  teamPlanner.sync(state, switched);
  button.title = user ? user.name + ' · My player card' : 'Log in or create account';
  button.setAttribute('aria-label', button.title);
  if (switched) {
    $('#editor').close();
    $('#cancelDialog').returnValue = '';
    $('#cancelDialog').close();
    auth.close();
    page = 'all';
    $('.hero').hidden = false;
  }
  updateLocations();
  render();
}

async function refresh(background = false) {
  if (busy) return;
  const current = ++revision;
  try {
    const state = await api('state');
    if (current !== revision) return;
    // Leave focused buttons and open filters alone when a poll finds no changes.
    if (background === true && lastState === JSON.stringify(state) &&
        !matches.some(m => m.kickoff <= Date.now())) return;
    applyState(state);
  } catch (error) {
    if (current === revision) notify(error.message);
  }
}

function requirePlayer(action) {
  if (!online || user) return action();
  openAccount(action);
}

function setRegistration(mode) {
  registering = mode;
  $('#authError').textContent = '';
  $('#nameField').hidden = !mode;
  $('#playerName').required = mode;
  $('#password').autocomplete = mode ? 'new-password' : 'current-password';
  $('#passwordHint').hidden = !mode;
  $('#authTitle').textContent = mode ? 'Create your account' : 'Log in to MatchUp';
  $('#authInfo').textContent = mode ? 'Choose a player name and a unique test password. This account stays on this computer.' :
    'Join games across Morocco and keep your favorite matches in one place.';
  $('#authSubmit').textContent = mode ? 'Create account' : 'Log in';
  $('#switchText').textContent = mode ? 'Already a player?' : 'New to MatchUp?';
  $('#authSwitch').textContent = mode ? 'Log in' : 'Create account';
}

function openAccount(next = null) {
  if (user) return playerCard.open();
  afterLogin = next;
  credentials.reset();
  credentials.hidden = !online;
  $('#localLink').hidden = online;
  if (!online) {
    $('#authTitle').textContent = 'Open player accounts';
    $('#authInfo').textContent = 'You’re in the offline demo. Double-click Start MatchUp.cmd in the project folder on Windows, or run node server.js. Then open the link below. Your offline games stay separate.';
  } else {
    setRegistration(false);
  }
  auth.showModal();
  if (!credentials.hidden) $('#email').focus();
}

$('#account').onclick = () => openAccount();
$('#authClose').onclick = () => auth.close();
auth.onclose = () => credentials.reset();
auth.oncancel = event => { if (busy) event.preventDefault(); };
$('#authSwitch').onclick = () => {
  setRegistration(!registering);
  $(registering ? '#playerName' : '#email').focus();
};

async function authenticate(action) {
  if (busy) return;
  busy = true;
  revision++;
  const controls = [$('#authSubmit'), $('#authSwitch'), $('#authClose'), $('#logout')];
  controls.forEach(button => button.disabled = true);
  $('#authError').textContent = '';
  const logout = action === 'logout';
  const next = logout ? null : afterLogin;
  try {
    await api(action, logout ? {} : {
      name: $('#playerName').value, email: $('#email').value, password: $('#password').value
    });
    const state = await api('state');
    if (!logout && !state.user) throw new Error('Allow cookies for MatchUp, then log in again.');
    applyState(state);
    auth.close();
    if (logout) showPage('all');
    notify(logout ? 'Logged out' : 'Welcome, ' + user.name + '!');
  } catch (error) {
    if (logout) $('#profileError').textContent = error.message;
    else $('#authError').textContent = error.message;
    return;
  } finally {
    busy = false;
    controls.forEach(button => button.disabled = false);
  }
  if (next) await next();
}

credentials.onsubmit = event => {
  event.preventDefault();
  return authenticate(registering ? 'register' : 'login');
};
$('#logout').onclick = () => authenticate('logout');
async function sendAction(route, data) {
  if (busy || !user) throw new Error('Please try again.');
  busy = true;
  revision++;
  try {
    applyState(await api(route, { ...data, player: user.id }));
  } catch (error) {
    busy = false;
    await refresh();
    throw error;
  } finally {
    busy = false;
  }
}
const playerCard = setupPlayerCard($, () => showPage('all'), sendAction);
const inbox = setupInbox($, sendAction, notify, playerCard.complete);
const teamPlanner = setupTeams($, sendAction, playerCard.complete, notify);

async function changeMatch(action, game, message) {
  if (busy || !user) return;
  busy = true;
  revision++;
  const creating = action === 'create';
  try {
    const data = creating ? game : { id: game.id };
    applyState(await api(action, { ...data, player: user.id }));
    if (creating) {
      $('#editor').close();
      showPage('mine');
      $('#results').scrollIntoView({ block: 'start' });
    }
    notify(message);
  } catch (error) {
    if (creating) $('#editorError').textContent = error.message;
    notify(error.message);
    busy = false;
    await refresh();
  } finally {
    busy = false;
  }
}

if (online) {
  $('footer').textContent = 'Local accounts · Sample venues are fictional · No pitch reservations or payments';
  $('#editorInfo').textContent = 'Choose a pitch you’ve arranged in Morocco. You’ll review each request before a player gets a spot.';
  $('#cancelDialog p').textContent = 'The match will be removed. Confirmed players and pending applicants will receive an alert.';
  paintIcons();
  refresh();
  window.addEventListener('focus', refresh);
  // Check for decisions while the page is open without interrupting a form.
  window.setInterval(() => {
    if (user && !document.hidden && !document.querySelector('dialog[open]:not(#inbox):not(#teams)')) refresh(true);
  }, 15000);
} else {
  save();
  updateLocations();
  render();
  window.addEventListener('focus', () => {
    updateLocations();
    render();
  });
}

