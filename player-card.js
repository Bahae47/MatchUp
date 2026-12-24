// The card uses a draft while editing. Cancel always restores the saved profile.
function setupPlayerCard($, browse, send) {
  const dialog = $('#profileDialog');
  const form = $('#profileForm');
  const roles = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', ATT: 'Attacker' };
  let state;
  let photo = null;
  let editing = false;
  let resume = null;
  let pending = false;
  let photoRequest = 0;

  function avatar(target, name, photo) {
    if (!photo) {
      target.textContent = name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
      return;
    }
    const image = document.createElement('img');
    image.alt = '';
    image.src = 'data:image/jpeg;base64,' + photo;
    target.replaceChildren(image);
  }

  function draft() {
    return {
      name: $('#profileName').value.trim(),
      city: $('#profileCity').value.trim(),
      position: $('#profilePosition').value,
      level: $('#profileLevel').value,
      photo
    };
  }

  function preview() {
    const data = editing ? draft() : { ...state.profile, name: state.user.name };
    const name = data.name || state.user.name;
    avatar($('#portrait'), name, data.photo);
    $('#cardName').textContent = name;
    $('#cardPosition').textContent = data.position || '—';
    $('#cardRole').textContent = roles[data.position] || 'Position';
    $('#cardCity').textContent = data.city || 'Morocco';
    $('#cardLevel').textContent = data.level || 'Skill level';
    $('#choosePhoto').textContent = data.photo ? 'Change photo' : 'Add photo';
    $('#removePhoto').hidden = !data.photo;
    $('#playedCount').textContent = state.profile.history.filter(g => g.played).length;
    $('#upcomingCount').textContent = state.matches.filter(g => g.host || g.joined).length;
    $('#savedCount').textContent = state.matches.filter(g => g.saved).length;
  }

  function historyRow(game) {
    const row = document.createElement('label');
    const summary = document.createElement('span');
    const title = document.createElement('b');
    title.textContent = game.venue;
    const date = new Date(game.kickoff).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const details = document.createElement('small');
    details.textContent = game.city + ' · ' + date + (game.host ? ' · Host' : '');
    summary.append(title, details);
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = !!game.played;
    check.onchange = async () => {
      if (pending) {
        check.checked = !!game.played;
        return;
      }
      const played = check.checked;
      await submit('attendance', { id: game.id, played }, played ? 'Match counted.' : 'Match removed from your total.');
    };
    row.append(summary, check, 'I played');
    return row;
  }

  function render() {
    preview();
    if (editing) return;
    const history = state.profile.history;
    $('#historyList').replaceChildren(...history.map(historyRow));
    $('#historyHint').textContent = history.length
      ? 'Tick the matches you played to update your total.'
      : 'Games you join or host will appear here after kickoff. You can then mark the ones you played.';
    $('#profileBrowse').hidden = history.length > 0;
  }

  function setMode(edit) {
    editing = edit;
    photoRequest++;
    photo = state.profile.photo;
    $('#profileError').textContent = '';
    $('#profileStatus').textContent = '';
    $('#profileTitle').textContent = resume ? 'Complete your profile' : edit ? 'Edit profile' : 'My player card';
    $('#profileRequired').hidden = !resume;
    $('#saveProfile').textContent = resume ? 'Save and continue' : 'Save profile';
    $('#historyPanel').hidden = edit;
    form.hidden = !edit;
    if (edit) {
      $('#profileName').value = state.user.name;
      $('#profileCity').value = cityName(state.profile.city);
      $('#profilePosition').value = state.profile.position || '';
      $('#profileLevel').value = state.profile.level || '';
    }
    render();
    dialog.scrollTop = 0;
  }

  function sync(next, switched) {
    state = next;
    if (switched) {
      resume = null;
      photoRequest++;
      dialog.close();
      form.reset();
      photo = null;
      $('#portrait').replaceChildren();
      $('#historyList').replaceChildren();
      $('#cardName').textContent = '';
      $('#cardCity').textContent = '';
    }
    if (!state.user) {
      $('#account').textContent = 'Log in';
      return;
    }
    avatar($('#account'), state.user.name, state.profile.photo);
    if (dialog.open && !switched) render();
  }

  async function submit(route, data, success) {
    if (pending) return;
    pending = true;
    const buttons = ['#saveProfile', '#discardProfile', '#editProfile', '#profileClose', '#logout', '#choosePhoto', '#removePhoto'];
    buttons.forEach(id => $(id).disabled = true);
    $('#profileError').textContent = '';
    $('#profileStatus').textContent = 'Saving…';
    try {
      await send(route, data);
      if (!dialog.open) return;
      if (editing && resume) {
        const next = resume;
        resume = null;
        dialog.close();
        next();
        return;
      }
      if (editing) setMode(false);
      $('#profileStatus').textContent = success;
    } catch (error) {
      if (dialog.open) {
        render();
        $('#profileError').textContent = error.message;
        $('#profileStatus').textContent = '';
      }
    } finally {
      pending = false;
      buttons.forEach(id => $(id).disabled = false);
    }
  }

  const input = $('#photoInput');
  $('#choosePhoto').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    $('#profileStatus').textContent = '';
    $('#profileError').textContent = '';
    const request = ++photoRequest;
    $('#saveProfile').disabled = true;
    try {
      if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
        throw new Error('Choose a JPG, PNG or WebP under 5 MB.');
      const bitmap = await createImageBitmap(file);
      try {
        if (request !== photoRequest) return;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 224;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#e3f5ec';
        ctx.fillRect(0, 0, 224, 224);
        const size = Math.min(bitmap.width, bitmap.height);
        ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 224, 224);
        photo = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
        preview();
      } finally {
        bitmap.close();
      }
    } catch (error) {
      if (request === photoRequest) $('#profileError').textContent = error.name === 'Error' ? error.message : 'Cannot open this photo. Try another image.';
    } finally {
      if (request === photoRequest) $('#saveProfile').disabled = false;
    }
  };
  $('#removePhoto').onclick = () => {
    photoRequest++;
    photo = null;
    $('#saveProfile').disabled = false;
    $('#profileError').textContent = '';
    preview();
  };
  $('#profileClose').onclick = () => dialog.close();
  dialog.oncancel = event => { if (pending) event.preventDefault(); };
  dialog.onclose = () => {
    if (dialog.open) return;
    photoRequest++;
    resume = null;
  };
  $('#editProfile').onclick = () => {
    setMode(true);
    $('#saveProfile').disabled = false;
    $('#profileName').focus();
  };
  $('#discardProfile').onclick = () => resume ? dialog.close() : setMode(false);
  $('#profileBrowse').onclick = () => {
    dialog.close();
    browse();
    $('#results').scrollIntoView({ block: 'start' });
  };
  form.oninput = preview;
  form.onsubmit = event => {
    event.preventDefault();
    return submit('profile', draft(), 'Profile saved.');
  };
  function complete(next, hint = 'Choose your home city, position and skill level so the organizer can review your request. A photo is optional.') {
    resume = next;
    $('#profileRequired').textContent = hint;
    setMode(true);
    $('#saveProfile').disabled = false;
    dialog.showModal();
    $('#profileCity').focus();
  }
  return { sync, complete, open() { resume = null; setMode(false); dialog.showModal(); } };
}
