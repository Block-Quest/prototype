/* Reads authored task text only, never the learner's written responses. */
(()=>{
  const byId=id=>document.getElementById(id);
  const classroom = document.documentElement?.dataset.blockquestMode === 'classroom' && window.location?.protocol !== 'file:';
  const sections=[...document.querySelectorAll('#screen > section')];
  const controls={pause:byId('speechPause'),stop:byId('speechStop'),rate:byId('speechRate'),status:byId('speechStatus'),text:byId('speechText')};
  const supported='speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const synth=supported?window.speechSynthesis:null;
  // Focus and in-page navigation should leave the task visible below the sticky bar.
  const bar=byId('readAloudBar');
  if(bar){
    const measure=()=>document.documentElement.style.setProperty('--reader-offset',Math.ceil(bar.getBoundingClientRect().height+16)+'px');
    measure();window.addEventListener('resize',measure);
    if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(measure);observer.observe(bar);window.addEventListener('pagehide',()=>observer.disconnect());}
  }

  const ui = window.BQI18n || {set(node, text, args = {}) {
    node.textContent = text.replace(/\{(\w+)\}/g, (_, key) => typeof args[key] === 'function' ? args[key]() : (args[key] ?? ''));
    return node;
  }};
  let serial = 0, mode = 'idle', localVoices = [], pending, player, audioUrl;
  function label(key) { ui.set(controls.pause, key); }
  function releaseAudio() {
    pending?.abort();
    pending = null;
    if (player) {
      player.onended = player.onerror = null;
      player.pause();
      player.removeAttribute('src');
      player = null;
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = null;
  }
  const text=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
  const readButtons=[];
  function status(message, args){ui.set(controls.status, message, args);}
  function idle(){releaseAudio();mode='idle';controls.pause.disabled=true;label('Pause reading');controls.stop.disabled=true;}
  function stop(message='Reading stopped. Choose a task whenever you are ready.'){
    serial++;if(synth){synth.cancel();synth.resume();}idle();status(message);
  }
  const voiceGroups = {
    en: {name: 'English', locales: ['en-gb', 'en-us'], blank: 'blank', then: 'then'},
    nb: {name: 'Norwegian', locales: ['nb-no', 'no-no'], blank: 'tomrom', then: 'deretter'},
    sv: {name: 'Swedish', locales: ['sv-se'], blank: 'lucka', then: 'sedan'},
    da: {name: 'Danish', locales: ['da-dk'], blank: 'hul', then: 'derefter'},
    de: {name: 'German', locales: ['de-de'], blank: 'Lücke', then: 'dann'},
    es: {name: 'Spanish', locales: ['es-es'], blank: 'espacio', then: 'después'},
    uk: {name: 'Ukrainian', locales: ['uk-ua'], blank: 'пропуск', then: 'потім'},
    ar: {name: 'Arabic', locales: ['ar'], blank: 'فراغ', then: 'ثم'},
  };
  const normalizeTag = tag => String(tag || '').replaceAll('_', '-').toLowerCase();
  function family(tag) {
    const prefix = normalizeTag(tag).split('-')[0];
    return prefix === 'no' ? 'nb' : prefix;
  }
  function matchVoice(language) {
    const tag = normalizeTag(language);
    const key = family(tag);
    if (!Object.hasOwn(voiceGroups, key)) return null;
    const group = voiceGroups[key];
    const candidates = localVoices.filter(voice => family(voice.lang) === key);
    const ordered = [tag, ...group.locales];
    const rank = voice => {
      const match = ordered.indexOf(normalizeTag(voice.lang));
      return (/natural|neural|google|apple/i.test(voice.name || '') ? 0 : 10) +
        (match < 0 ? ordered.length : match);
    };
    return candidates.sort((a, b) => rank(a) - rank(b))[0];
  }
  function voices(updateStatus = true) {
    localVoices = synth?.getVoices().filter(v => v.localService && Object.hasOwn(voiceGroups, family(v.lang))) || [];
    for (const button of readButtons) button.disabled = !matchVoice('en-GB');
    if (updateStatus && mode === 'idle') {
      status(classroom || matchVoice('en-GB') ? 'Choose a read-aloud button. Reading is optional.' :
        supported ? 'No installed English reading voice is available yet. You can still read every task on screen.' :
          'Read-aloud is not supported in this browser. All task descriptions and questions remain available as text.');
    }
  }

  function started(title) {
    mode = 'reading';
    controls.pause.disabled = controls.stop.disabled = false;
    label('Pause reading');
    status('Reading: {title}.', {title});
  }
  function ended(token) {
    if (token !== serial) return;
    idle();
    status('Reading finished. You can read this task again.');
  }
  function nativeSpeech(title, body, language, token) {
    voices(false);
    const voice = matchVoice(language);
    if (!voice) {
      idle();
      const group = voiceGroups[family(language)] || voiceGroups.en;
      status('No installed {language} reading voice is available. You can still read the task on screen.', {
        language: () => window.BQI18n?.t(group.name) || group.name,
      });
      return;
    }
    const utterance = new SpeechSynthesisUtterance(body);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = Number(controls.rate.value);
    started(title);
    utterance.onend = () => ended(token);
    utterance.onerror = error => {
      if (token !== serial) return;
      idle();
      status(error.error === 'not-allowed' ? 'Reading was blocked by the browser. Try the read button again, or use the written task.' :
        'The device could not read this task. Use the written instructions or try again.');
    };
    try { synth.speak(utterance); }
    catch { idle(); status('Reading is unavailable on this device. All written tasks remain available.'); }
  }

  async function playAudio(title, token) {
    try {
      await player.play();
      if (token === serial && player) started(title);
    } catch (error) {
      if (token !== serial || !player) return;
      if (error.name !== 'NotAllowedError') throw error;
      mode = 'ready';
      controls.pause.disabled = false;
      label('Play reading');
      status('Choose Play reading to start the audio.');
    }
  }

  async function speak(title, getText, language = 'en-GB', credentials) {
    stop();
    const key = family(language);
    const group = Object.hasOwn(voiceGroups, key) ? voiceGroups[key] : voiceGroups.en;
    const body = getText().replace(/_{2,}/g, ` ${group.blank} `).replace(/\s*→\s*/g, `, ${group.then} `).replace(/\s+/g, ' ').trim();
    if (window.BQI18n) window.BQI18n.raw(controls.text, body);
    else controls.text.textContent = body;
    controls.text.setAttribute('lang', language);
    controls.text.setAttribute('data-title', title);
    const token = serial;
    let fallbackStarted = false;
    const fallback = () => {
      if (token !== serial || fallbackStarted) return;
      fallbackStarted = true;
      releaseAudio();
      nativeSpeech(title, body, language, token);
    };
    if (!classroom || !credentials?.token || !window.Audio || window.navigator?.onLine === false || body.length > 4096) {
      fallback();
      return;
    }

    pending = new AbortController();
    mode = 'loading';
    controls.stop.disabled = false;
    status('Preparing natural audio…');
    try {
      const response = await window.fetch('/api/tts', {
        method: 'POST',
        signal: AbortSignal.any([pending.signal, AbortSignal.timeout(25000)]),
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + credentials.token},
        body: JSON.stringify({text: body, speed: Number(controls.rate.value), joinCode: credentials.joinCode}),
      });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw Error('Audio unavailable');
      const audio = await response.blob();
      if (token !== serial) return;
      pending = null;
      audioUrl = URL.createObjectURL(audio);
      player = new window.Audio(audioUrl);
      player.onended = () => ended(token);
      player.onerror = fallback;
      const disclosure = byId('neuralDisclosure');
      if (disclosure) disclosure.hidden = false;
      await playAudio(title, token);
    } catch {
      fallback();
    }
  }
  function button(anchor,title,getText,label='Read task aloud'){
    const b=document.createElement('button');b.type='button';b.className='read-task';ui.set(b,label);b.setAttribute('aria-label',`${window.BQI18n?.t(label) || label}: ${title}`);b.disabled=!supported;b.onclick=()=>speak(title,getText);anchor.after(b);readButtons.push(b);
  }
  if (!classroom) {
    button(sections[0].querySelector('h1'),'Base camp',()=> 'Base camp. '+text(sections[0].querySelector('.intro'))+' '+text(sections[0].querySelector('.mission-goal'))+' All areas are open. Start with the field guide for a worked example, or choose the bridge, workshop or lookout. No countdown. No lost points. Hints and retries are available.');
    button(sections[1].querySelector('h2'),'Field guide',()=> 'Field guide. '+text(sections[1].querySelector('.story'))+' Some verbs change instead of adding E D. Take, took, taken. Yesterday, I took some wood. Took tells a finished past event. I have taken some wood. After have here, use the participle taken. After did or did not, use the base form.');
    button(sections[2].querySelector('h2'),'Bridge current log entry',()=>text(sections[2].querySelector('.mission-goal'))+' '+text(byId('bridgeQuestion'))+' Choose a word: '+[...byId('bridgeChoices').children].map(text).join(', ')+'. '+text(byId('bridgeInstruction')));
    const workshopPanels=sections[3].querySelectorAll('.panel');
    button(workshopPanels[0].querySelector('h3'),'Workshop sentence repair',()=>text(sections[3].querySelector('.mission-goal'))+' Repair the log. '+text(workshopPanels[0].querySelector('p'))+' '+text(workshopPanels[0].querySelector('label'))+' Type your word, then select Repair sentence. You can select Show recipe for help.');
    button(workshopPanels[1].querySelector('h3'),'Workshop verb form',()=> 'Craft a complete sentence. '+text(byId('participle').previousElementSibling)+' Choose a form: choose, chose, chosen. Then select Craft sentence. You can select Show recipe for help.');
    button(sections[4].querySelector('h2'),'Lookout reflection',()=>text(sections[4].querySelector('.mission-goal'))+' '+text(sections[4].querySelector('.story'))+' Your selected question is: '+byId('question').value+' Your sentence starter is: '+byId('starter').value+' Write your idea and a reason. You can ask either fictional character a question. Then write a reply considering another view, or ask a follow-up question. Select Review my reflection and raise flag when ready.');
    button(sections[5].querySelector('h2'),'Quest journal',()=>text(byId('journalWorld'))+' Tick the skills that feel ready: '+[...sections[5].querySelectorAll('fieldset label')].map(text).join(' ')+' '+text(sections[5].querySelector('label[for=exit]'))+' Writing is optional. Select Review my next step when ready.');
    // Optional extension has its own reader, inside its disclosure.
    const extensionLabel=sections[2].querySelector('label[for=retell]');
    button(extensionLabel,'Optional builder challenge',()=>text(extensionLabel)+' Use the recipe book to check your verbs. Your writing is not automatically assessed.');
  }
  controls.pause.onclick = () => {
    if (mode === 'reading') {
      if (player) player.pause();
      else synth.pause();
      mode = 'paused';
      label('Resume reading');
      status('Reading paused. Choose Resume reading to continue.');
    } else if (mode === 'paused' || mode === 'ready') {
      const token = serial;
      if (player) {
        void playAudio(controls.text.getAttribute('data-title') || '', token).catch(() => {
          if (serial === token) player?.onerror();
        });
      } else {
        synth.resume();
        mode = 'reading';
        label('Pause reading');
        status('Reading resumed.');
      }
    }
  };
  controls.stop.onclick=()=>stop();
  controls.rate.onchange=()=>{if(mode!=='idle')stop('Reading speed changed. Choose the task’s read button to restart at this speed.');};
  document.addEventListener('taskchange',()=>stop());
  document.addEventListener('bq-read', event => {
    const detail = event.detail;
    if (typeof detail?.title === 'string' && typeof detail.text === 'string') {
      void speak(detail.title, () => detail.text, detail.language, detail);
    }
  });
  // Stop speech before an overlay or a different selected question changes context.
  for(const id of ['pause','teacher','reset','question','starter'])byId(id)?.addEventListener(['question','starter'].includes(id)?'change':'click',()=>stop());
  window.addEventListener('pagehide',()=>stop());
  synth?.addEventListener('voiceschanged',()=>voices());
  voices();
})();
