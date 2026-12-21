(function(root) {
'use strict';

function mount({shell, teacherContent, classroom, onJoin}) {
  const doc = shell.ownerDocument;
  const join = doc.createElement('section');
  join.className = 'panel classroom-panel';
  join.setAttribute('aria-labelledby', 'classroomJoinTitle');
  join.innerHTML = `<h1 id="classroomJoinTitle">Join a classroom quest</h1>
    <form><label for="classroomJoinCode">Join code</label>
    <div class="classroom-input"><input id="classroomJoinCode" name="joinCode" type="text"
      maxlength="6" required spellcheck="false" autocapitalize="characters" autocomplete="off"
      aria-describedby="classroomAlias"><button class="primary" type="submit">Join quest</button></div>
    <p id="classroomAlias">You’ll get an explorer callsign. Your teacher sees the callsign, quest stage and retries.</p>
    <p role="status"></p></form>`;
  shell.prepend(join);
  const joinForm = join.querySelector('form');
  const joinCode = joinForm.elements.joinCode;
  const joinStatus = joinForm.querySelector('[role=status]');
  const joinButton = joinForm.querySelector('button');
  const linkedCode = new URLSearchParams(root.location.hash.slice(1)).get('join')?.toUpperCase();
  if (root.BQStore.validJoinCode(linkedCode)) joinCode.value = linkedCode;
  else joinCode.value = classroom.savedSession()?.joinCode || '';

  async function submitJoin() {
    if (joinButton.disabled) return;
    joinStatus.textContent = 'Opening the quest…';
    joinButton.disabled = true;
    try {
      const session = await classroom.join(joinCode.value.trim().toUpperCase());
      if (!teacherVisible) onJoin(session);
      joinStatus.textContent = '';
    } catch (error) {
      joinStatus.textContent = error.message;
    } finally {
      joinButton.disabled = false;
    }
  }
  joinForm.onsubmit = event => {
    event.preventDefault();
    void submitJoin();
  };

  const unlock = doc.createElement('form');
  unlock.className = 'panel classroom-panel';
  unlock.innerHTML = `<label for="classroomStaffCode">Staff access code</label>
    <div class="classroom-input"><input id="classroomStaffCode" name="access" type="password"
      required maxlength="200" autocomplete="off"><button type="submit" class="primary">Unlock Teacher Mode</button></div>
    <p role="status"></p>`;
  teacherContent.before(unlock);
  const unlockButton = unlock.querySelector('button');
  const unlockStatus = unlock.querySelector('[role=status]');
  let unlocking = 0;
  let teacherVisible = false;

  const dashboard = doc.createElement('section');
  dashboard.className = 'panel classroom-panel';
  dashboard.setAttribute('aria-labelledby', 'classroomDashboardTitle');
  dashboard.innerHTML = `<h2 id="classroomDashboardTitle">Live class progress</h2>
    <label for="classroomQuest">Classroom quest</label><div class="classroom-input"><select id="classroomQuest"></select>
    <button id="classroomRefresh" type="button">Refresh quests</button></div>
    <div id="classroomShare" hidden><label for="classroomShareUrl">Shareable join link</label>
      <div class="classroom-input"><input id="classroomShareUrl" type="url" readonly>
      <button type="button" id="classroomCopy">Copy link</button></div>
      <p>Join code <strong id="classroomShareCode"></strong></p><p id="classroomCopyStatus" role="status"></p>
    </div><p id="classroomDashboardStatus" role="status"></p><p id="classroomTotals"></p>
    <div class="classroom-table" hidden><table>
      <caption>Explorer progress</caption><thead><tr><th scope="col">Callsign</th><th scope="col">Stage</th>
      <th scope="col">Retries by obstacle</th><th scope="col">Status</th></tr></thead><tbody></tbody>
    </table></div>`;
  teacherContent.prepend(dashboard);
  const field = selector => dashboard.querySelector(selector);
  const questPicker = field('#classroomQuest');
  const share = field('#classroomShare');
  const shareUrl = field('#classroomShareUrl');
  const copyStatus = field('#classroomCopyStatus');
  const dashboardStatus = field('#classroomDashboardStatus');
  const totals = field('#classroomTotals');
  const table = field('.classroom-table');
  const rows = field('tbody');
  let pollTimer, pollRequest, selected = '', resultKey = '';

  function note(text) {
    if (dashboardStatus.textContent !== text) dashboardStatus.textContent = text;
  }

  function renderSessions({concept, sessions}) {
    const key = JSON.stringify([concept, sessions]);
    if (key === resultKey) return;
    resultKey = key;
    const complete = sessions.filter(row => row.completed).length;
    const retries = sessions.reduce((sum, row) => sum + row.retries_by_step.reduce((n, count) => n + count, 0), 0);
    const conceptName = root.BQStore.conceptLabels[concept] || 'Curriculum concept';
    totals.textContent = sessions.length ?
      `${complete} of ${sessions.length} explorers completed · ${conceptName} · ${retries} retries` :
      'No explorers have joined this quest yet.';
    rows.replaceChildren();
    for (const row of sessions) {
      const tr = doc.createElement('tr');
      for (const value of [row.callsign, ['Briefing', 'Puzzle', 'Journal'][row.current_stage],
        row.retries_by_step.join(' / '), row.completed ? 'Complete' : 'In progress']) {
        const td = doc.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      rows.append(tr);
    }
    table.hidden = sessions.length === 0;
  }

  async function poll() {
    if (!selected || !teacherVisible || !classroom.accessCode || doc.hidden || pollRequest && !pollRequest.signal.aborted) return;
    const request = new AbortController();
    pollRequest = request;
    const code = selected;
    try {
      const result = await classroom.dashboard(code, request.signal);
      if (request.signal.aborted) return;
      renderSessions(result);
      note('Updating every 4 seconds.');
    } catch (error) {
      if (request.signal.aborted) return;
      if (error.status === 401) {
        lock();
        unlockStatus.textContent = 'Enter the staff access code to reconnect.';
      } else {
        note(error.message || 'Class progress is temporarily unavailable.');
      }
    } finally {
      if (pollRequest === request) pollRequest = null;
    }
  }

  function selectQuest() {
    selected = questPicker.value;
    resultKey = '';
    pollRequest?.abort();
    totals.textContent = '';
    table.hidden = true;
    copyStatus.textContent = '';
    share.hidden = !selected;
    if (selected) {
      const url = new URL('/', root.location.href);
      url.hash = 'join=' + selected;
      shareUrl.value = url.href;
      field('#classroomShareCode').textContent = selected;
    }
    note(selected ? 'Loading class progress…' : 'Publish a quest to start a classroom session.');
    void poll();
  }
  questPicker.onchange = selectQuest;
  field('#classroomCopy').onclick = async () => {
    try {
      await root.navigator.clipboard.writeText(shareUrl.value);
      copyStatus.textContent = 'Join link copied.';
    } catch {
      shareUrl.focus();
      shareUrl.select();
      copyStatus.textContent = 'Copy the selected link.';
    }
  };

  function showQuests(quests, code = selected) {
    questPicker.replaceChildren();
    for (const quest of quests) {
      questPicker.add(new Option(`${quest.title} · ${quest.join_code}`, quest.join_code));
    }
    questPicker.disabled = quests.length === 0;
    if (quests.some(quest => quest.join_code === code)) questPicker.value = code;
    selectQuest();
  }

  const refresh = field('#classroomRefresh');
  refresh.onclick = async () => {
    const currentUnlock = unlocking;
    refresh.disabled = true;
    try {
      const {quests} = await classroom.list();
      if (currentUnlock === unlocking) showQuests(quests);
    } catch (error) {
      if (currentUnlock === unlocking) note(error.message);
    } finally {
      refresh.disabled = false;
    }
  };

  function lock() {
    unlocking++;
    pollRequest?.abort();
    root.clearInterval(pollTimer);
    classroom.lock();
    unlock.hidden = false;
    unlockButton.disabled = false;
    unlock.elements.access.value = '';
    teacherContent.hidden = true;
    questPicker.replaceChildren();
    rows.replaceChildren();
    totals.textContent = '';
    selected = '';
  }
  unlock.onsubmit = async event => {
    event.preventDefault();
    unlockButton.disabled = true;
    unlockStatus.textContent = 'Opening Teacher Mode…';
    const requestId = ++unlocking;
    try {
      const code = unlock.elements.access.value;
      const {quests} = await classroom.request('unlock', {}, code);
      if (requestId !== unlocking) return;
      classroom.accessCode = code;
      unlock.elements.access.value = '';
      unlock.hidden = true;
      teacherContent.hidden = false;
      showQuests(quests);
      pollTimer = root.setInterval(poll, 4000);
    } catch (error) {
      if (requestId === unlocking) unlockStatus.textContent = error.message;
    } finally {
      if (requestId === unlocking) unlockButton.disabled = false;
    }
  };
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) void poll(); });
  lock();

  return {
    render(teacher, playing) {
      if (!teacher && teacherVisible) lock();
      teacherVisible = teacher;
      join.hidden = teacher || playing;
    },
    published(code, title) {
      if (!classroom.accessCode) return;
      if (![...questPicker.options].some(option => option.value === code)) {
        questPicker.add(new Option(`${title} · ${code}`, code));
      }
      questPicker.disabled = false;
      questPicker.value = code;
      selectQuest();
      shareUrl.focus();
    },
  };
}

root.BQClassroomUI = {mount};
})(globalThis);
