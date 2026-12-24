// Private match updates: incoming applications, outgoing requests and decisions.
function setupInbox($, send, notify, completeProfile) {
  const dialog = $('#inbox');
  const confirm = $('#requestDialog');
  const tabs = ['review', 'sent', 'alerts'];
  const outcomes = { accepted: 'Request accepted', declined: 'Request declined',
    cancelled: 'Match cancelled', expired: 'Kickoff passed without a decision' };
  const positions = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', ATT: 'Attacker' };
  let state, tab, filter, target;
  const expanded = new Set();
  let sending = false;

  function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function when(game) {
    return game.city + ' · ' + new Date(game.kickoff).toLocaleString('en-GB',
      { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function card(profile) {
    const item = element('div', 'applicant');
    const avatar = element('span', 'miniPortrait', Array.from(profile.name)[0].toUpperCase());
    if (profile.photo) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = 'data:image/jpeg;base64,' + profile.photo;
      avatar.replaceChildren(image);
    }
    const info = element('div', 'applicantInfo');
    const traits = [positions[profile.position], profile.level, profile.city].filter(Boolean);
    const summary = element('span', '', traits.join(' · ') || 'New player');
    info.append(element('strong', '', profile.name), summary);
    const played = element('span', 'appearances');
    played.append(element('b', '', profile.played), 'Played');
    item.append(avatar, info, played);
    if (profile.requestId) {
      const view = element('button', 'viewApplicant');
      const details = element('dl', 'footballDetails');
      for (const [label, value] of [['Position', positions[profile.position]], ['Skill level', profile.level],
        ['Home city', profile.city], ['Matches played', profile.played]]) {
        const field = element('div', '');
        field.append(element('dt', '', label), element('dd', '', value ?? 'Not set'));
        details.append(field);
      }
      function display(open) {
        item.classList.toggle('expanded', open);
        summary.hidden = played.hidden = open;
        details.hidden = !open;
        view.textContent = open ? 'Hide profile' : 'View profile';
        view.setAttribute('aria-expanded', String(open));
        view.setAttribute('aria-label', view.textContent + ' for ' + profile.name);
      }
      view.onclick = () => {
        if (expanded.has(profile.requestId)) expanded.delete(profile.requestId);
        else expanded.add(profile.requestId);
        display(expanded.has(profile.requestId));
      };
      info.append(view);
      item.append(details);
      display(expanded.has(profile.requestId));
    }
    return item;
  }

  const count = id => state.applications.filter(r => r.game === id).length;
  const outgoing = () => state.matches.filter(m => m.requestStatus === 'pending');
  const unread = () => state.notifications.filter(n => !n.seen).length;
  const match = id => state.matches.find(game => game.id === id);

  function action(label, route, data, message, style) {
    const button = element('button', style, label);
    button.onclick = async () => {
      if (sending) return;
      sending = true;
      button.disabled = true;
      $('#inboxStatus').textContent = '';
      try {
        await send(route, data);
        $('#inboxStatus').textContent = message;
      } catch (error) {
        $('#inboxStatus').textContent = error.message;
      } finally {
        button.disabled = false;
        sending = false;
      }
    };
    return button;
  }

  function requestRow(game, applicant) {
    const item = element('section', 'requestItem');
    item.append(element('h3', '', game.venue), element('p', '', when(game)));
    const buttons = element('div', 'decisionRow');
    if (applicant) {
      item.append(card(applicant));
      const data = { id: game.id, requestId: applicant.requestId };
      const free = spotsLeft(game);
      const accept = action('Accept', 'accept', data, applicant.name + ' joined your match.', 'primary');
      const incomplete = profileProblem(applicant);
      if (incomplete) item.append(element('p', 'profileWarning', 'Waiting for this player to complete their profile.'));
      accept.disabled = !free || !!incomplete;
      buttons.append(element('span', '', free ? free + (free === 1 ? ' spot left' : ' spots left') : 'Full'),
        action('Decline', 'decline', data, 'Request declined.', 'decline'), accept);
    } else {
      if (profileProblem(state.profile)) {
        const finish = element('button', 'completeApplicant', 'Complete profile');
        finish.onclick = () => {
          dialog.close();
          completeProfile(() => open('sent'));
        };
        item.append(element('p', 'profileWarning', 'Complete your profile so the organizer can accept you.'), finish);
      }
      buttons.append(element('span', '', 'Awaiting approval'),
        action('Withdraw', 'withdraw', { id: game.id }, 'Request withdrawn.', 'decline'));
    }
    item.append(buttons);
    return item;
  }

  function alertRow(note) {
    const row = element('section', 'requestItem alertItem ' + note.outcome);
    const label = element('strong', '', outcomes[note.outcome]);
    if (!note.seen) label.append(element('small', '', 'New'));
    row.append(label, element('h3', '', note.venue), element('p', '', when(note)));
    return row;
  }

  function render() {
    for (const key of tabs) $('#' + key + 'Tab').setAttribute('aria-pressed', String(tab === key));
    $('#reviewCount').textContent = state.applications.length || '';
    $('#sentCount').textContent = outgoing().length || '';
    $('#alertsCount').textContent = unread() || '';
    $('#readAlerts').hidden = tab !== 'alerts' || !unread();
    $('#allRequests').hidden = tab !== 'review' || !filter;
    let rows, empty;
    if (tab === 'review') {
      rows = state.applications.filter(r => (!filter || r.game === filter) && match(r.game))
        .map(r => requestRow(match(r.game), r));
      empty = filter && match(filter) ? 'No pending requests for ' + match(filter).venue + '.' :
        'Requests for matches you organize will appear here.';
    } else if (tab === 'sent') {
      rows = outgoing().map(game => requestRow(game));
      empty = 'You have no pending requests. Look for “Request to join” on a player’s match.';
    } else {
      rows = state.notifications.map(alertRow);
      empty = 'You’ll see decisions and cancellations here.';
    }
    if (!rows.length) rows.push(element('p', 'inboxEmpty', empty));
    $('#inboxItems').replaceChildren(...rows);
  }

  function open(selected, gameId = null) {
    expanded.clear();
    tab = selected;
    filter = gameId;
    $('#inboxStatus').textContent = '';
    render();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  function sync(next, switched) {
    state = next;
    if (switched) {
      expanded.clear();
      dialog.close();
      confirm.close();
      $('#inboxItems').replaceChildren();
      $('#requestPreview').replaceChildren();
      $('#inboxStatus').textContent = '';
      target = null;
    }
    const total = state.applications.length + unread();
    $('#bell').hidden = !state.user;
    $('#bellCount').hidden = !total;
    $('#bellCount').textContent = total > 99 ? '99+' : total;
    $('#bell').setAttribute('aria-label', 'Requests and notifications' + (total ? ' (' + total + ')' : ''));
    if (dialog.open && state.user) render();
  }

  function ask(id) {
    const game = match(id);
    if (!game || game.host || game.joined || game.requestStatus || !spotsLeft(game)) {
      return notify('Match status changed. Check My matches.');
    }
    if (profileProblem(state.profile)) return completeProfile(() => ask(id));
    target = id;
    $('#requestGame').textContent = game.venue;
    $('#requestWhen').textContent = when(game);
    $('#requestPreview').replaceChildren(card({ ...state.profile, name: state.user.name,
      played: state.profile.history.filter(g => g.played).length }));
    $('#requestError').textContent = '';
    confirm.showModal();
  }

  $('#requestForm').onsubmit = async event => {
    event.preventDefault();
    if (sending) return;
    sending = true;
    $('#sendRequest').disabled = true;
    try {
      await send('request', { id: target });
      confirm.close();
      notify('Request sent. Check the bell for updates.');
    } catch (error) {
      $('#requestError').textContent = error.message;
    } finally {
      sending = false;
      $('#sendRequest').disabled = false;
    }
  };
  $('#requestClose').onclick = () => confirm.close();
  $('#bell').onclick = () => open(state.applications.length ? 'review' : unread() ? 'alerts' : outgoing().length ? 'sent' : 'alerts');
  $('#inboxClose').onclick = () => dialog.close();
  for (const key of tabs) $('#' + key + 'Tab').onclick = () => open(key);
  $('#allRequests').onclick = () => open('review');
  $('#readAlerts').onclick = async () => {
    try {
      await send('read', { through: state.notifications[0].id });
      $('#inboxStatus').textContent = 'Alerts marked as read.';
    } catch (error) {
      $('#inboxStatus').textContent = error.message;
    }
  };
  return { sync, ask, count, open };
}
