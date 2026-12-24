// At most 14 players. Try every split with equal sizes (one extra for Green if odd).
function balanceTeams(players) {
  if (players.length > 14) throw new RangeError('MatchUp supports up to 7v7.');
  const ratings = { Beginner: 1, Intermediate: 2, Advanced: 3 };
  const target = Math.ceil(players.length / 2);
  const green = [], blue = [];
  let best, lowest = Infinity;

  function checkSplit() {
    let skill = 0;
    const roles = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
    function count(team, sign) {
      for (const player of team) {
        skill += sign * (ratings[player.level] || 2);
        if (player.position) roles[player.position] += sign;
      }
    }
    count(green, 1);
    count(blue, -1);
    // Prioritize distributing keepers, then skill, then outfield roles.
    const positions = Math.abs(roles.DEF) + Math.abs(roles.MID) + Math.abs(roles.ATT);
    const cost = Math.abs(roles.GK) * 1000 + Math.abs(skill) * 20 + positions;
    if (cost < lowest) {
      lowest = cost;
      best = [green.slice(), blue.slice()];
    }
  }

  function assign(index) {
    if (index === players.length) return checkSplit();
    for (const team of [green, blue]) {
      if (team.length === (team === green ? target : players.length - target)) continue;
      team.push(players[index]);
      assign(index + 1);
      team.pop();
    }
  }

  assign(0);
  return best;
}

if (typeof module !== 'undefined') module.exports = balanceTeams;

function setupTeams($, send, completeProfile, notify) {
  const dialog = $('#teams');
  const form = $('#guestForm');
  const roles = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', ATT: 'Attacker' };
  const levels = ['Beginner', 'Intermediate', 'Advanced'];
  const label = p => p.name || 'Guest ' + p.slot;
  const status = $('#teamStatus');
  let matches = [], game, fields, sides;

  function node(tag, text) {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  }

  function playerRow(player) {
    const row = node('li', '');
    const info = node('div', '');
    const name = node('bdi', label(player));
    info.append(name, node('small', [roles[player.position], player.level].filter(Boolean).join(' · ') || 'Unspecified'));
    row.append(node('b', player.position || '—'), info);
    if (player.organizer) row.append(node('em', 'You'));
    return row;
  }

  function showTeams() {
    $('#teamsTitle').textContent = 'Balanced teams';
    $('#teamMatch').textContent = game.venue + ' · ' + game.size + 'v' + game.size + ' · ' + game.players + ' confirmed';
    $('#lineup').hidden = false;
    form.hidden = true;
    status.textContent = '';
    fields = [];
    $('#guestRows').replaceChildren();
    sides = balanceTeams(game.squad);
    ['green', 'blue'].forEach((color, i) => {
      $('#' + color + 'Count').textContent = sides[i].length + '/' + game.size;
      $('#' + color + 'Players').replaceChildren(...sides[i].map(playerRow));
    });
    $('#editGuests').hidden = !game.squad.some(p => p.slot);
    $('#teamProfile').hidden = !!game.squad[0].level && !!game.squad[0].position;
    $('#copyTeams').disabled = game.players < 2;
    const missing = game.squad.some(p => !p.level || !p.position);
    $('#teamHint').textContent = game.players < 2 ? 'Wait for another player to join before splitting the teams.' :
      'Split by goalkeeper, skill level and position.' +
      (missing ? ' Missing levels count as intermediate. Unknown positions stay flexible.' : '') +
      (game.players % 2 ? ' Green has one extra player.' : '');
    dialog.scrollTop = 0;
  }

  function open(id) {
    game = matches.find(m => m.id === id && m.host && m.kickoff > Date.now());
    if (!game) return notify('This match is no longer available.');
    showTeams();
    dialog.showModal();
  }

  function sync(state, switched) {
    matches = state.matches;
    const current = matches.find(m => m.host && m.id === game?.id);
    if (switched || !current) {
      dialog.close();
      game = sides = fields = null;
      for (const id of ['#greenPlayers', '#bluePlayers', '#guestRows']) $(id).replaceChildren();
      $('#teamMatch').textContent = '';
      return;
    }
    if (!dialog.open) return;
    const changed = JSON.stringify(current.squad) !== JSON.stringify(game.squad);
    game = current;
    if (changed && form.hidden) {
      showTeams();
      status.textContent = 'Lineup updated.';
    }
  }

  function select(title, options, value) {
    const box = document.createElement('select');
    box.setAttribute('aria-label', title);
    box.append(new Option(title, ''));
    for (const [key, name] of Object.entries(options)) box.append(new Option(name, key));
    box.value = value;
    return box;
  }

  $('#editGuests').onclick = () => {
    $('#teamsTitle').textContent = 'Edit guests';
    $('#lineup').hidden = true;
    status.textContent = '';
    form.hidden = false;
    fields = game.squad.filter(p => p.slot).map(p => {
      const row = node('fieldset', '');
      const title = 'Guest ' + p.slot;
      const name = document.createElement('input');
      name.placeholder = 'Nickname';
      name.setAttribute('aria-label', 'Nickname');
      name.maxLength = 32;
      name.value = p.name;
      const position = select('Position', roles, p.position);
      const level = select('Skill level', Object.fromEntries(levels.map(l => [l, l])), p.level);
      row.append(node('legend', title), name, position, level);
      $('#guestRows').append(row);
      return { name, position, level };
    });
    fields[0].name.focus();
  };

  form.onsubmit = async event => {
    event.preventDefault();
    const guests = fields.map(f => ({ name: f.name.value, position: f.position.value, level: f.level.value }));
    $('#saveGuests').disabled = true;
    try {
      await send('guests', { id: game.id, guests });
      if (!dialog.open) return;
      showTeams();
      status.textContent = 'Guests saved. Teams balanced.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      $('#saveGuests').disabled = false;
    }
  };
  $('#teamProfile').onclick = () => {
    const id = game.id;
    dialog.close();
    completeProfile(() => open(id), 'Choose your home city, position and skill level so MatchUp can balance your team.');
  };
  $('#copyTeams').onclick = async () => {
    const lines = sides.map((side, i) => (i ? 'Team Blue' : 'Team Green') + '\n' +
      side.map(p => label(p) + (p.position ? ' (' + p.position + ')' : '')).join('\n'));
    try {
      await navigator.clipboard.writeText([game.venue, ...lines].join('\n\n'));
      status.textContent = 'Teams copied. You can paste them into your group chat.';
    } catch {
      status.textContent = 'Clipboard unavailable. Select and copy the names manually.';
    }
  };
  $('#discardGuests').onclick = showTeams;
  $('#teamsClose').onclick = () => dialog.close();
  return { sync, open };
}
