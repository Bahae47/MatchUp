// 1. Read the last session or create six sample games.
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
matches = matches.filter(match => match.kickoff > Date.now());
if (!matches.some(match => !match.host)) {
  matches.push(...sampleMatches(new Date()));
}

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
  if ($('#format').value && match.size !== Number($('#format').value)) return false;
  const day = $('#day').value;
  if (day === 'week') return daysUntil(match.kickoff) < 7;
  return day === '' || daysUntil(match.kickoff) === Number(day);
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
    <div class="row">
      <div class="time"><i data-icon="Clock3"></i>${day} · ${time}</div>
      <button class="icon bookmark" aria-pressed="${!!match.saved}"><i data-icon="Bookmark"></i></button>
    </div>
    <h3></h3>
    <div class="place"><i data-icon="MapPin"></i><span></span></div>
    <div class="meta">
      <span><i data-icon="Users"></i>${match.size}v${match.size}</span>
      <span><i data-icon="ChartNoAxesColumn"></i><span class="level"></span></span>
      <strong>${match.price ? match.price + ' MAD' : 'Free'}</strong>
    </div>
    <div class="row count">
      <span><b>${match.players}</b> / ${match.size * 2} players</span>
      <span class="spots">${free === 0 ? 'Full' : free === 1 ? '1 spot left' : free + ' spots left'}</span>
    </div>
    <div class="meter" aria-hidden="true">${'<span></span>'.repeat(match.players)}${'<i></i>'.repeat(free)}</div>
    <button class="action ${active ? 'active' : ''}" ${!active && !free ? 'disabled' : ''}>
      ${label} ${active || !free ? '' : '<i data-icon="ArrowRight"></i>'}
    </button>`;
  card.querySelector('h3').textContent = match.venue;
  card.querySelector('.level').textContent = match.level;
  card.querySelector('.place span').textContent = match.area + ', Fès';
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

function render() {
  $('#sectionTitle').textContent = {all: 'Upcoming matches', mine: 'My matches', saved: 'Saved matches'}[page];
  document.querySelectorAll('[data-page]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.page === page));
  });
  const results = matches.filter(visible).sort((a, b) => a.kickoff - b.kickoff);
  $('#cards').replaceChildren(...results.map(createCard));
  if (!results.length) {
    const filtered = $('#day').value || $('#format').value;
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
  render();
  $('#feedback').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => $('#feedback').textContent = '', 2600);
}

function showPage(name) {
  page = name;
  $('#day').value = '';
  $('#format').value = '';
  render();
}

// 3. Connect the buttons and form to the actions above.
document.querySelectorAll('[data-page]').forEach(button => {
  button.onclick = () => showPage(button.dataset.page);
});
$('#day').onchange = render;
$('#format').onchange = render;

const form = $('#newMatch');
const fields = form.elements;
$('#create').onclick = () => {
  form.reset();
  fields.players.max = 10;
  fields.kickoff.setCustomValidity('');
  $('#editor').showModal();
};
$('#close').onclick = () => $('#editor').close();
fields.size.onchange = () => fields.players.max = 2 * fields.size.value;
fields.kickoff.oninput = () => fields.kickoff.setCustomValidity('');
form.onsubmit = event => {
  event.preventDefault();
  const kickoff = new Date(fields.kickoff.value).getTime();
  if (kickoff <= Date.now()) {
    fields.kickoff.setCustomValidity('Choose a future time.');
    fields.kickoff.reportValidity();
    return;
  }
  matches.push({
    id: 'local-' + Date.now(), host: true, kickoff,
    venue: fields.venue.value.trim(), area: fields.area.value.trim(),
    price: Number(fields.price.value), size: Number(fields.size.value),
    players: Number(fields.players.value), level: fields.level.value
  });
  $('#editor').close();
  showPage('mine');
  update('Match created on this device');
};

save();
render();
window.addEventListener('focus', render);

