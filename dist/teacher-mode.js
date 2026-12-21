/* Teacher builder, draft review, Oracle inbox and quest player. */
(()=>{
'use strict';
const M = BQModel, G = BQGenerator, I = BQI18n;
const ui = (tag, key, cls) => I.set(el(tag, undefined, cls), key);
const uiButton = (key, action, cls) => I.set(btn(key, action, cls), key);
const live = document.documentElement.dataset.blockquestMode === 'classroom' && location.protocol !== 'file:';
let storage, tabStorage;
if (live) {
  storage = {getItem: () => null, setItem() {}, removeItem() {}};
  try { tabStorage = window.sessionStorage; } catch {}
} else {
  try { storage = window.localStorage; }
  catch (error) { storage = {getItem() { throw error; }, setItem() { throw error; }, removeItem() { throw error; }}; }
}
const store = new BQStore.QuestStore(storage);
const $ = id => document.getElementById(id);
let activeGame = null, previewGame = null, generation = null;
let classroomView, classroom, activeSessionToken;
function el(tag,content,cls){const node=document.createElement(tag);if(content!==undefined)node.textContent=content;if(cls)node.className=cls;return node;}
function btn(label,fn,cls){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;}
function safe(fn){try{return fn();}catch(e){message(e.message);return null;}}
function message(value){I.set($('lmsMessage'),value);$('lmsRecovery').hidden=!/saved|storage|saving|read|quota/i.test(value);}
const shell=el('section',undefined,'lms-shell');shell.innerHTML=`<p id="lmsMessage" class="lms-message" role="status" aria-live="polite"></p><div id="lmsRecovery" hidden><button type="button" id="temporaryMode">Continue without saving</button><button type="button" id="backupLms">Download saved LMS backup</button><p>Temporary mode keeps changes only until this page is closed or reloaded.</p></div><section id="oracleInbox" aria-label="Oracle assignments"></section><section id="teacherView" hidden aria-labelledby="teacherTitle"><div class="teacher-hero"><span class="tag" data-i18n="TEACHER MODE · QUEST BUILDER">TEACHER MODE · QUEST BUILDER</span><h1 id="teacherTitle" data-i18n="Build their next adventure.">Build their next adventure.</h1><p data-i18n="Bring your lesson material. Preview a small quest before assigning it.">Bring your lesson material. Preview a small quest before assigning it.</p></div><p class="lms-local-note">Publishing assigns a quest only in this browser on this device. These test modes are not separate accounts.</p><form id="builderForm"><div class="builder-grid"><div><label for="questSubject" data-i18n="Class / subject">Class / subject</label><select id="questSubject" required></select>
<div id="customSubjectField" hidden><label for="customSubject" data-i18n="Custom subject">Custom subject</label><input id="customSubject" type="text" maxlength="80"></div>
</div><div><label for="questTopic" data-i18n="Topic">Topic</label><input id="questTopic" type="text" required maxlength="80" list="questTopicSuggestions"><datalist id="questTopicSuggestions"></datalist></div><div><label for="questLanguage" data-i18n="Quest language">Quest language</label><select id="questLanguage"></select></div></div><label for="questTitle" data-i18n="Quest title (optional)">Quest title (optional)</label><input id="questTitle" type="text" maxlength="100" placeholder="For example: The division workshop" data-i18n-placeholder="For example: The division workshop"><label for="curriculumFile" data-i18n="Upload curriculum (.txt or .md, up to 100 KB)">Upload curriculum (.txt or .md, up to 100 KB)</label><input id="curriculumFile" type="file" accept=".txt,.md,text/plain,text/markdown"><div id="curriculumDrop" class="curriculum-drop" role="region" aria-label="Curriculum file drop area" data-i18n-label="Curriculum file drop area"><p data-i18n="Or drop a .txt / .md file here.">Or drop a .txt / .md file here.</p><p class="mini" data-i18n="For PDF or Word files, copy the lesson text into the box below.">For PDF or Word files, copy the lesson text into the box below.</p></div><p id="fileStatus" class="mini" role="status" aria-live="polite"></p><label for="curriculumText" data-i18n="Or paste / edit your lesson material">Or paste / edit your lesson material</label><textarea id="curriculumText" maxlength="20000" rows="8" required placeholder="Paste the material students should read and practise…" data-i18n-placeholder="Paste the material students should read and practise…"></textarea><p class="mini" id="textCount">0 / 20,000 characters</p><p class="mini">Uploading a file or choosing Generate quest sends the lesson text to the configured AI service. Review the mission and its solutions before assigning it. The offline generator is available when AI is unavailable.</p><p id="builderStatus" class="builder-status" role="status" aria-live="polite" tabindex="-1"></p><button id="generateQuest" class="primary" type="submit" data-i18n="Generate quest">Generate quest</button></form><section id="draftPreview" hidden aria-label="Quest preview" data-i18n-label="Quest preview"></section><section class="class-review" aria-labelledby="classReviewTitle"><h2 id="classReviewTitle" data-i18n="Class review">Class review</h2><p data-i18n="Concepts ranked by retries recorded in this browser.">Concepts ranked by retries recorded in this browser.</p><div id="classRetrySummary"></div></section><section aria-labelledby="teacherLibraryTitle"><h2 id="teacherLibraryTitle" data-i18n="Your quest shelf">Your quest shelf</h2><div id="teacherShelf"></div></section></section><section id="questPlayer" hidden aria-label="Assigned quest player"></section>`;
$('screen').before(shell);
I.label($('questPlayer'), 'Assigned quest player');
const library=el('section',undefined,'assigned-library');library.innerHTML='<div class="mission-heading"><div><span class="eyebrow">ASSIGNED ADVENTURES</span><h2>Your quest shelf</h2></div><p>Choose an assignment. Return whenever you are ready.</p></div><div id="studentShelf" class="quest-shelf"></div>';
document.querySelector('.base-camp .camp-note').before(library);
const origNavigation=document.querySelector('.navigation');const originalNav=document.querySelector('aside');
const syncStatus = el('p', '', 'mini');
syncStatus.setAttribute('role', 'status');
if (live) {
  const view = $('teacherView');
  const content = el('div');
  view.querySelector('.lms-local-note').remove();
  view.querySelector('.class-review').remove();
  content.append($('builderForm'), $('draftPreview'), $('teacherShelf').closest('section'));
  view.append(content);
  I.set($('builderForm').querySelector('#curriculumText + p + p'),
    'The AI service processes lesson text to generate a draft. The classroom database saves the reviewed game only.');
  const attestation = el('label');
  attestation.className = 'classroom-notice';
  const check = el('input');
  check.type = 'checkbox';
  check.id = 'classroomReviewMaterial';
  attestation.append(check, ui('span', 'I checked that the lesson material contains no personal information.'));
  $('builderForm').prepend(attestation);
  classroom = new BQStore.ClassroomStore({
    sessionStorage: tabStorage,
    onSync(text) { I.set(syncStatus, text); },
  });
  classroomView = BQClassroomUI.mount({shell, teacherContent: content, classroom, onJoin: openClassroomQuest});
} else {
  $('classroomJoin').remove();
}

function openClassroomQuest({quest: row, token, progress}) {
  const quest = G.fromClassroom(row);
  if (activeSessionToken !== token) {
    const task = quest.tasks[0];
    store.commit(data => {
      data.quests = data.quests.filter(item => !item.id.startsWith('classroom-'));
      data.quests.push(quest);
      data.progress[quest.id] = {
        answers: {[task.id]: {placed: progress.placed, done: progress.completed}},
        completed: progress.completed ? [task.id] : [],
        step: progress.currentStage,
      };
      data.retries[quest.id] = {[task.id]: {...progress.retriesByStep}};
    });
    activeSessionToken = token;
  }
  launch(quest.id);
}

function syncClassroomQuest(quest) {
  if (!live || quest.id !== 'classroom-' + classroom.active?.joinCode) return;
  const task = quest.tasks[0];
  const progress = store.progress(quest.id);
  const retries = store.retryCounts(quest.id, task.id);
  classroom.update({
    currentStage: progress.step,
    retriesByStep: task.gameConfig.puzzle.targets.map((_, index) => Math.min(999, retries[index] || 0)),
    completed: progress.completed.includes(task.id),
    placed: progress.answers[task.id]?.placed || [],
  });
}
const subjectSelect = $('questSubject');
const customSubject = $('customSubject');
const topicInput = $('questTopic');
for (const subject of Object.keys(M.SUBJECTS)) subjectSelect.add(I.set(new Option(subject, subject), subject));
subjectSelect.add(I.set(new Option('', '__custom'), '+ Add custom subject…'));
for (const [tag, label] of Object.entries(M.LANGUAGES)) $('questLanguage').append(new Option(label, tag));
$('questLanguage').value = M.questLanguage(store.data.builder.language);

function updateSubject() {
  const subject = subjectSelect.value;
  const custom = subject === '__custom';
  $('customSubjectField').hidden = !custom;
  customSubject.required = custom;
  customSubject.disabled = !custom;
  $('questTopicSuggestions').replaceChildren(
    ...(Object.hasOwn(M.SUBJECTS, subject) ? M.SUBJECTS[subject] : []).map(topic => I.set(new Option(topic, topic), topic)),
  );
}
const savedSubject = store.data.builder.subject;
const defaultSubject = savedSubject === 'Social Economics' ? 'Social Studies & Economics' : savedSubject;
subjectSelect.value = Object.hasOwn(M.SUBJECTS, defaultSubject) ? defaultSubject : '__custom';
if (subjectSelect.value === '__custom') customSubject.value = savedSubject;
updateSubject();
topicInput.value = store.data.builder.topic;
$('questTitle').value = store.data.builder.title;
$('curriculumText').value = store.data.builder.text;

function builderValues() {
  return {
    subject: (subjectSelect.value === '__custom' ? customSubject.value : subjectSelect.value).trim(),
    topic: topicInput.value.trim(), language: $('questLanguage').value,
    title: $('questTitle').value, text: $('curriculumText').value,
  };
}
let builderTimer;
function saveBuilder() {
  clearTimeout(builderTimer);
  I.set($('textCount'), '{used} / {max} characters', {
    used: () => $('curriculumText').value.length.toLocaleString(I.language),
    max: () => (20000).toLocaleString(I.language),
  });
  builderTimer = setTimeout(() => safe(() => store.setBuilder(builderValues())), 250);
}
subjectSelect.onchange = () => {
  updateSubject();
  topicInput.value = '';
  if (!customSubject.disabled) customSubject.focus();
  saveBuilder();
};
for (const id of ['customSubject', 'questTopic', 'questLanguage', 'questTitle', 'curriculumText']) {
  $(id).addEventListener('input', saveBuilder);
}
function builderStatus(value, error = false, args) {
  const node = $('builderStatus');
  I.set(node, value, args);
  node.classList.toggle('builder-error', error);
  if (error) node.focus();
}

function closePreview() {
  previewGame?.stop();
  previewGame = null;
  $('draftPreview').hidden = true;
}

function invalidateGeneration() {
  generation?.abort();
  generation = null;
  closePreview();
}

function updateGenerateButton() {
  const busy = importer.pending || generation !== null;
  const button = $('generateQuest');
  button.disabled = busy;
  I.set(button, importer.pending ? 'Reading material…' : generation ? 'Generating quest…' : 'Generate quest');
  $('builderForm').setAttribute('aria-busy', String(busy));
}

const importer = BQUpload.createImporter({
  applyText(text) {
    $('curriculumText').value = text;
    saveBuilder();
    message('');
  },
  onPending(pending) {
    if (pending) invalidateGeneration();
    updateGenerateButton();
  },
  onStatus(value, error, args) {
    I.set($('fileStatus'), value, args);
    builderStatus(value, error, args);
  },
});

for (const id of ['questSubject', 'customSubject', 'questTopic', 'questLanguage', 'questTitle', 'curriculumText']) {
  $(id).addEventListener(['questSubject', 'questLanguage'].includes(id) ? 'change' : 'input', () => {
    if (id === 'curriculumText') importer.edited();
    invalidateGeneration();
    updateGenerateButton();
    builderStatus('');
    if (live && id === 'curriculumText') $('classroomReviewMaterial').checked = false;
  });
}

async function loadCurriculum(file) {
  if (live && !$('classroomReviewMaterial').checked) {
    builderStatus('Check the file for personal information and confirm before uploading.', true);
    return;
  }
  const text = await importer.load(file);
  if (text !== undefined && !importer.pending && $('curriculumText').value === text &&
      store.data.role === 'teacher') {
    await generateDraft();
  }
}

$('curriculumFile').onchange = () => {
  const file = $('curriculumFile').files[0];
  $('curriculumFile').value = '';
  void loadCurriculum(file);
};
const drop = $('curriculumDrop');
drop.ondragover = event => {
  event.preventDefault();
  drop.classList.add('file-hover');
};
drop.ondragleave = () => drop.classList.remove('file-hover');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('file-hover');
  const files = event.dataTransfer?.files;
  if (files?.length !== 1) {
    builderStatus('Drop one .txt or .md file at a time.', true);
    return;
  }
  void loadCurriculum(files[0]);
};

$('builderForm').noValidate = true;
$('builderForm').onsubmit = event => {
  event.preventDefault();
  void generateDraft();
};

async function generateDraft() {
  if (importer.pending || generation || store.data.role !== 'teacher') return;
  const request = new AbortController();
  generation = request;
  closePreview();
  updateGenerateButton();
  builderStatus('Generating a quest from your lesson material…');
  try {
    clearTimeout(builderTimer);
    const input = builderValues();
    if (!M.validCategory(input.subject) || !M.validCategory(input.topic)) throw Error('Enter a subject and topic.');
    if (!input.text.trim()) throw Error('Choose a .txt or .md file, or paste your lesson text.');
    if (live && (!classroom.accessCode || !$('classroomReviewMaterial').checked)) {
      throw Error('Confirm the lesson material contains no personal information before generating.');
    }
    store.setBuilder(input);
    const quest = await G.generateDraft(input, {signal: request.signal, accessCode: classroom?.accessCode});
    if (generation !== request) return;
    store.saveDraft(quest);
    renderPreview(quest);
    renderShelf();
    builderStatus(quest.generator === 'offline' ? 'Offline draft ready for review.' : 'AI draft ready for review.');
    $('draftPreview').focus();
  } catch (error) {
    if (generation !== request) return;
    builderStatus('Could not generate the quest. {reason}', true, {reason: () => I.t(error.message)});
    message('');
  } finally {
    if (generation === request) {
      generation = null;
      updateGenerateButton();
    }
  }
}

function read(title, text, language = 'en-GB') {
  const session = classroom?.active;
  const token = store.data.role === 'teacher' ? classroom?.accessCode : session?.token;
  document.dispatchEvent(new CustomEvent('bq-read', {detail: {title, text, language, token, joinCode: session?.joinCode}}));
}
function reader(title,value,language){return uiButton('Read aloud',()=>read(title,typeof value==='function'?value():value,language),'read-task');}
function draftLabel(quest) {
  if (quest.generator === 'llm') return 'AI-generated quest';
  if (quest.generator === 'offline' || quest.generator === 'mock') return 'Offline quest';
  return 'Original quest';
}

function renderPreview(quest) {
  previewGame?.stop();
  previewGame = null;
  const box = $('draftPreview');
  box.hidden = false;
  box.tabIndex = -1;
  box.replaceChildren(
    el('span', draftLabel(quest), 'tag'),
    el('h2', quest.title),
    el('p', `${quest.subject} / ${quest.topic}`),
  );
  const source = el('details');
  source.append(ui('summary', 'Source material'), el('p', quest.source, 'source-text'));
  box.append(source);
  const reviewStatus = el('p', '', 'builder-status');
  reviewStatus.setAttribute('role', 'status');
  reviewStatus.tabIndex = -1;
  const check = el('input');
  check.type = 'checkbox';
  check.id = 'approveDraft';
  const reviewLabel = el('label');
  reviewLabel.append(check, ui('span', 'I reviewed the mission and its solutions.'));
  const unsaved = new Set();
  const missionEditors = new Map();

  function requireCurrentDraft() {
    const current = store.data.quests.find(item => item.id === quest.id);
    if (!current || current.status !== 'draft' || JSON.stringify(current) !== JSON.stringify(quest)) {
      throw Error('This draft changed. Reopen it from your quest shelf before continuing.');
    }
    return current;
  }

  function report(text, error = false) {
    I.set(reviewStatus, text);
    reviewStatus.classList.toggle('builder-error', error);
    if (error) reviewStatus.focus();
  }

  let publishing = false;
  const publish = uiButton('Publish Quest', async () => {
    if (publishing) return;
    try {
      requireCurrentDraft();
      if (unsaved.size || !check.checked) throw Error('Save and review the mission before assigning it.');
      if (live) {
        publishing = true;
        publish.disabled = true;
        report('Publishing classroom quest…');
        const {joinCode} = await classroom.publish(quest);
        store.commit(data => { data.quests = data.quests.filter(item => item.id !== quest.id); });
        if ($('draftPreview').contains(publish)) {
          closePreview();
          $('draftPreview').replaceChildren();
          if ($('curriculumText').value.trim() === quest.source) {
            $('curriculumText').value = '';
            $('classroomReviewMaterial').checked = false;
            store.setBuilder(builderValues());
            saveBuilder();
          }
        }
        classroomView.published(joinCode, quest.title);
        message('Classroom quest published. Share the join link or code.');
      } else {
        store.publish(quest.id);
        closePreview();
        message('Quest assigned locally. Switch to Student Mode to see The Oracle notification.');
      }
      renderShelf();
      renderOracle();
    } catch (error) {
      report(error.message, true);
    } finally {
      publishing = false;
      publish.disabled = !check.checked || unsaved.size > 0;
    }
  }, 'primary');
  publish.disabled = true;
  check.onchange = () => { publish.disabled = publishing || !check.checked || unsaved.size > 0; };

  for (const task of quest.tasks) {
    const panel = el('article', undefined, 'panel');
    panel.append(el('h3', task.title), el('p', task.prompt));
    if (task.gameConfig) {
      const config = task.gameConfig;
      panel.append(el('p', config.selectionReason));
      const solution = el('details');
      solution.append(ui('summary', 'Puzzle solutions and evidence'));
      const mappings = el('ol');
      for (const target of config.puzzle.targets) {
        const link = config.puzzle.solution.find(item => item.targetId === target.id);
        const piece = config.puzzle.pieces.find(item => item.id === link.pieceId);
        mappings.append(el('li', `${target.inscription} → ${piece.label}`));
      }
      solution.append(mappings);
      for (const item of config.evidence) {
        solution.append(el('blockquote', item.quote));
      }
      panel.append(solution);

      const editor = el('form');
      editor.append(ui('h4', 'Edit mission'));
      const fields = {};
      for (const [key, label, value, maxLength] of [
        ['title', 'Mission title', config.mission.title, 100],
        ['briefing', 'Briefing', config.mission.briefing, 1000],
        ['objective', 'Objective', config.mission.objective, 1000],
        ['success', 'Success message', config.mission.success, 1000],
        ['nextSector', 'Next sector', config.mission.nextSector, 1000],
        ['hint', 'Hint', config.hint, 1500],
      ]) {
        const input = el(key === 'title' || key === 'nextSector' ? 'input' : 'textarea');
        if (input.tagName === 'INPUT') input.type = 'text';
        else input.rows = 2;
        input.value = value;
        input.required = true;
        input.id = `mission-${task.id}-${key}`;
        input.maxLength = maxLength;
        const fieldLabel = ui('label', label);
        fieldLabel.htmlFor = input.id;
        fields[key] = input;
        editor.append(fieldLabel, input);
      }
      missionEditors.set(task.id, {editor, fields});
      const save = ui('button', 'Save mission changes');
      save.type = 'submit';
      save.disabled = true;
      editor.append(save);
      const preview = el('details');
      preview.append(ui('summary', 'Play mission preview'));
      const scene = el('div');
      preview.append(scene);
      preview.ontoggle = () => {
        if (!preview.open) {
          scene.game?.stop();
          if (previewGame === scene.game) previewGame = null;
          scene.game = null;
          if (!box.hidden) document.dispatchEvent(new Event('taskchange'));
          return;
        }
        if (box.hidden || !scene.isConnected) return;
        if (unsaved.has(task.id)) {
          scene.replaceChildren(ui('p', 'Save your changes to play this version.'));
          return;
        }
        previewGame?.stop();
        box.querySelectorAll('details[data-mission-preview][open]').forEach(other => {
          if (other !== preview) other.open = false;
        });
        scene.game = BQComponents.mount(scene, config, {onSave() {}, onRead: (title, text, language = quest.language) => read(title, text, language)});
        previewGame = scene.game;
      };
      preview.dataset.missionPreview = '';
      editor.oninput = () => {
        unsaved.add(task.id);
        save.disabled = false;
        check.checked = false;
        check.disabled = true;
        publish.disabled = true;
        preview.open = false;
        report('Save your mission changes before publishing.');
      };
      editor.onsubmit = event => {
        event.preventDefault();
        try {
          let revised = requireCurrentDraft();
          for (const id of unsaved) {
            const pending = missionEditors.get(id);
            if (!pending.editor.reportValidity()) return;
            const values = Object.fromEntries(Object.entries(pending.fields).map(([key, field]) => [key, field.value]));
            const {hint, ...mission} = values;
            revised = G.editMission(revised, id, mission, hint);
          }
          store.saveDraft(revised);
          renderPreview(revised);
          renderShelf();
          const status = $('draftPreview').querySelector('.builder-status');
          I.set(status, 'Mission saved. Review the updated draft before assigning it.');
          status.focus();
        } catch (error) {
          report(error.message, true);
        }
      };
      panel.append(editor, preview);
    } else if (task.mechanic === 'lock') {
      panel.append(el('p', `Console: ${task.equation} · Power code: ${task.code}`), el('p', task.success));
    } else if (task.type === 'game') {
      const list = el('ol');
      task.slots.forEach((value, i) => list.append(el('li', `${value} → ${task.items.find(item => item.id === task.solution[i]).label}`)));
      panel.append(list, el('p', task.success));
    } else if (task.type === 'choice') {
      const list = el('ul');
      task.options.forEach((value, i) => list.append(el('li', value + (i === task.answer ? ' — correct answer' : ''))));
      panel.append(list);
    } else if (task.type === 'short-answer') {
      panel.append(el('p', `Answer: ${task.answer}`));
    } else if (task.type === 'reflection') {
      panel.append(el('p', 'Open reflection. Students review their own reasoning.'));
    }
    if (!task.gameConfig) panel.append(el('p', task.explanation));
    box.append(panel);
  }
  box.append(reviewStatus, reviewLabel, publish);
}
function switchRole(role){safe(()=>{importer.edited();invalidateGeneration();updateGenerateButton();clearTimeout(builderTimer);if(store.data.role==='teacher')store.setBuilder(builderValues());store.setRole(role);document.dispatchEvent(new Event('taskchange'));render();message('');});}
$('studentMode').onclick=()=>switchRole('student');$('teacherMode').onclick=()=>switchRole('teacher');
function cardImage(q){const image=el('img');image.src=questArtwork(q);image.alt='';image.loading='lazy';image.decoding='async';return image;}
function renderClassReview() {
  if (live) return;
  const panel = $('classRetrySummary');
  panel.replaceChildren();
  const summary = store.retrySummary();
  if (!summary.length) {
    panel.append(el('p', 'Retries from assigned quests will appear here as students play.'));
    return;
  }
  const list = el('ol', undefined, 'concept-retries');
  for (const row of summary) {
    const item = el('li');
    const label = el('div');
    label.append(el('strong', row.concept), el('p', `${row.subject} / ${row.topic}`));
    const numbers = el('div', undefined, 'concept-retry-count');
    numbers.append(el('strong', `${row.retries} ${row.retries === 1 ? 'retry' : 'retries'}`),
      el('p', `${row.obstacles} ${row.obstacles === 1 ? 'obstacle' : 'obstacles'} across ${row.quests} ${row.quests === 1 ? 'quest' : 'quests'}`));
    item.append(label, numbers);
    list.append(item);
  }
  panel.append(list);
}

function renderShelf(){renderClassReview();const teacher=$('teacherShelf'),student=$('studentShelf');teacher.replaceChildren();student.replaceChildren();const original=el('article',undefined,'assigned-card');original.append(cardImage(M.BUILTIN));original.append(el('span','ORIGINAL ADVENTURE','tag'),el('h3',M.BUILTIN.title),el('p',M.BUILTIN.description),uiButton('Play original adventure',()=>launch(M.BUILTIN.id)));student.append(original);
 if(!store.data.quests.some(q=>!live || q.status==='draft'))teacher.append(ui('p','No quests yet. Add lesson material to generate a draft.'));
 for(const q of store.data.quests.slice().reverse()){if(live && q.status==='published')continue;const card=el('article',undefined,'assigned-card');card.append(cardImage(q),el('span',`${q.subject} / ${q.topic} · ${q.status==='published'?'Assigned':'Draft'}`,'tag'),el('h3',q.title),el('p',draftLabel(q)));if(q.status==='draft')card.append(uiButton('Review draft',()=>{invalidateGeneration();updateGenerateButton();renderPreview(q);$('draftPreview').focus();}));else card.append(el('p','Published locally. This assignment is available in Student Mode.'));teacher.append(card);
 if(q.status==='published'){const c=el('article',undefined,'assigned-card');const image=cardImage(q);const progress=store.progress(q.id);c.append(image,el('span',`${q.subject} / ${q.topic}`,'tag'),el('h3',q.title),el('p',`${progress.completed.length} of ${q.tasks.length} tasks recorded`),uiButton('Play quest',()=>launch(q.id),'primary'));student.append(c);}}
 }
function renderOracle(){const box=$('oracleInbox');box.replaceChildren();box.hidden=live||store.data.role!=='student';if(box.hidden)return;for(const n of store.data.notifications.filter(n=>!n.read)){const q=store.data.quests.find(q=>q.id===n.questId);if(!q)continue;const banner=el('article',undefined,'oracle-banner');banner.append(el('span','✦','oracle-symbol'),el('p',`The Oracle has assigned you to a new quest: ${q.title}.`),uiButton('Launch quest',()=>launch(q.id),'primary'));box.append(banner);}}
function launch(id){safe(()=>{store.launch(id);document.dispatchEvent(new Event('taskchange'));render();if(id===M.BUILTIN.id)show(0);else $('questPlayer').focus();message('');});}
function render(){activeGame?.stop();activeGame=null;const teacher=store.data.role==='teacher';$('teacherMode').setAttribute('aria-pressed',String(teacher));$('studentMode').setAttribute('aria-pressed',String(!teacher));$('teacherView').hidden=!teacher;$('screen').hidden=live||teacher||!!store.data.activeQuest&&store.data.activeQuest!==M.BUILTIN.id;const generated=!teacher&&store.data.activeQuest&&store.data.activeQuest!==M.BUILTIN.id;originalNav.hidden=live||teacher||!!generated;origNavigation.hidden=live||teacher||!!generated;classroomView?.render(teacher,!!generated);$('questPlayer').hidden=!generated;renderShelf();renderOracle();if(generated){const q=store.data.quests.find(q=>q.id===store.data.activeQuest&&q.status==='published');if(q)renderPlayer(q);else safe(()=>{store.home();render();});}}
$('questPlayer').tabIndex=-1;
originalNav.addEventListener('click',e=>{if(e.target.closest('#steps button'))safe(()=>{store.launch(M.BUILTIN.id);render();});});
function playerSave(q,p){store.saveProgress(q.id,p);syncClassroomQuest(q);}
function journalReader(checks) {
  return uiButton('Read aloud', () => read('Your quest journal', checks.map(check => I.t(check)).join(' '),
    M.questLanguage(I.language)), 'read-task');
}
function questProgress(node, quest, progress, last) {
  return I.set(node, '{done} of {total} world tasks recorded · Step {step} of {count}',
    {done: progress.completed.length, total: quest.tasks.length, step: progress.step + 1, count: last + 1});
}
function renderPlayer(q){activeGame?.stop();activeGame=null;const box=$('questPlayer');box.replaceChildren();const p=store.progress(q.id),last=q.tasks.length+1;p.step=Math.max(0,Math.min(last,p.step));box.append(uiButton(live?'Back to join screen':'Back to quest shelf',()=>safe(()=>{store.home();render();show(0);})),I.set(el('span',undefined,'tag'),'{subject} / {topic} · {detail}',{
 subject: () => I.t(q.subject), topic: () => I.t(q.topic),
 detail: live ? classroom.active.callsign : () => I.t(draftLabel(q)),
}),el('h1',q.title),questProgress(el('p',undefined,'quest-progress'),q,p,last));
 if(live)box.append(syncStatus);else{const source=el('details');source.append(ui('summary','Open source material'),el('p',q.source,'source-text'));box.append(source);}const panel=el('section',undefined,'panel player-task');box.append(panel);
 if(p.step===0){panel.append(ui('h2',q.guide.title),reader(q.title, [q.intro, q.guide.example].join(' '), q.language),el('p',q.intro),ui('p',q.guide.text),el('blockquote',q.guide.example,'story'));}
 else if(p.step===last){panel.append(ui('h2','Your quest journal'),ui('p','These are your own checks, not a test score.'));q.selfCheck.forEach((skill,i)=>{const label=el('label');label.append(ui('span',skill));const check=el('input');check.type='checkbox';check.checked=p.selfCheck.includes(i);check.onchange=()=>safe(()=>{p.selfCheck=check.checked?[...new Set([...p.selfCheck,i])]:p.selfCheck.filter(v=>v!==i);playerSave(q,p);});label.prepend(check);panel.append(label);});panel.append(journalReader(q.selfCheck),ui('p',live?'You can revisit the puzzle or stop here. Your teacher sees the quest stage and retries.':'You can revisit any task or stop here.'));}
 else if (q.tasks[p.step - 1].type === 'game') {
   const task = q.tasks[p.step - 1];
   const options = {
     saved: p.answers[task.id],
     retryCounts: store.retryCounts(q.id, task.id),
     onFailure(index) {
       const count = store.recordFailure(q.id, task.id, index);
       syncClassroomQuest(q);
       return count;
     },
     onRead: (title, text, language = q.language) => read(title, text, language),
     onSave(gameState, complete) {
       const next = JSON.parse(JSON.stringify(p));
       next.answers[task.id] = gameState;
       if (complete && !next.completed.includes(task.id)) next.completed.push(task.id);
       playerSave(q, next);
       Object.assign(p, next);
       questProgress(box.querySelector('.quest-progress'),q,p,last);
     },
   };
   activeGame = task.gameConfig
     ? BQComponents.mount(panel, task.gameConfig, options)
     : BQGame.mount(panel, task, options);
 }
 else{const t=q.tasks[p.step-1];panel.append(el('span',t.type==='reflection'?'LOOKOUT · THINK & WONDER':'WORKSHOP · BUILD A WORD','tag'),el('h2',t.title),reader(t.title,()=>`${t.prompt} ${t.options?'Choices: '+t.options.join(', '):''}`,q.language),el('p',t.prompt));const key=t.id;let input,other;
 if(t.type==='choice'){const field=el('fieldset');field.append(ui('legend','Choose an answer'));t.options.forEach((value,i)=>{const label=el('label',value,'quest-option');const radio=el('input');radio.type='radio';radio.name='questAnswer';radio.value=String(i);radio.checked=p.answers[key]===String(i);radio.onchange=()=>safe(()=>{p.answers[key]=String(i);playerSave(q,p);});label.prepend(radio);field.append(label);});panel.append(field);}
 else{const label=ui('label',t.type==='reflection'?'Your idea and a reason':'Your answer');input=el(t.type==='reflection'?'textarea':'input');if(t.type!=='reflection')input.type='text';input.id='generatedAnswer';label.htmlFor=input.id;input.value=typeof p.answers[key]==='string'?p.answers[key]:'';input.oninput=()=>{p.answers[key]=input.value;safe(()=>playerSave(q,p));};panel.append(label,input);
 if(t.type==='reflection'){for(const view of t.perspectives)panel.append(el('blockquote',view,'story'));const label2=ui('label','Another view or a follow-up question');other=el('textarea');other.id='generatedOther';label2.htmlFor=other.id;other.value=p.answers[key+'-other']||'';other.oninput=()=>{p.answers[key+'-other']=other.value;safe(()=>playerSave(q,p));};panel.append(label2,other);}}
 const feedback=el('p',undefined,'feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
 panel.append(uiButton(t.type==='reflection'?'Record reflection':'Check answer',()=>safe(()=>{let ok=false,result;const answer=p.answers[key];if(t.type==='choice'){if(answer===undefined){feedback.textContent='Choose an answer first. Hints are available.';return;}ok=Number(answer)===t.answer;result=ok?`Block placed. ${t.explanation}`:`Try again. ${t.hint}`;}
 else if(t.type==='short-answer'){if(!String(answer||'').trim()){feedback.textContent='Type a word first, or use the hint.';return;}ok=answer.trim().toLocaleLowerCase()===t.answer.toLocaleLowerCase();result=ok?`Craft complete. ${t.explanation}`:`Try again. ${t.hint}`;}
 else{if(!String(answer||'').trim()||!other.value.trim()){feedback.textContent='Add an idea and another view or question. A short response is fine.';return;}ok=true;result=`Reflection recorded. ${t.explanation}`;}
 if(ok&&!p.completed.includes(key))p.completed.push(key);playerSave(q,p);feedback.textContent=result;questProgress(box.querySelector('.quest-progress'),q,p,last);}),'primary'),uiButton('Show hint',()=>{feedback.textContent=t.hint;}),feedback);
 }
 const nav=el('div',undefined,'navigation');const back=uiButton('Previous',()=>navigate(-1));back.disabled=p.step===0;const next=uiButton(p.step===last?(live?'Return to join screen':'Return to shelf'):'Continue',()=>p.step===last?safe(()=>{store.home();render();show(0);}):navigate(1),'primary');nav.append(back,next);box.append(nav);
 function navigate(delta){safe(()=>{p.step+=delta;playerSave(q,p);document.dispatchEvent(new Event('taskchange'));renderPlayer(q);box.focus();});}
}
$('temporaryMode').onclick=()=>{store.temporary();message('Temporary mode: changes will be lost on reload or close.');render();};$('backupLms').onclick=()=>safe(()=>{const blob=new Blob([storage.getItem(BQStore.KEY)||'{}'],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='blockquest-lms-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
if(!live)window.addEventListener('storage',e=>{if(e.key===BQStore.KEY){try{const next=new BQStore.QuestStore(storage);if(next.problem){message(next.problem);return;}invalidateGeneration();updateGenerateButton();store.data=next.data;render();message('Assignments updated from another tab in this browser.');}catch(e){message(e.message);}}});
saveBuilder();render();
$('studentMode').disabled = $('teacherMode').disabled = false;
if(store.problem)message(store.problem);
})();
