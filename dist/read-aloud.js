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

  let current=null, serial=0, mode='idle', localVoices=[];
  const text=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
  const readButtons=[];
  function status(message){controls.status.textContent=message;}
  function idle(){mode='idle';current=null;controls.pause.disabled=true;controls.pause.textContent='Pause reading';controls.stop.disabled=true;}
  function stop(message='Reading stopped. Choose a task whenever you are ready.'){
    serial++;if(synth){synth.cancel();synth.resume();}idle();status(message);
  }
  const voiceGroups = {
    en: {name: 'English', locales: ['en-gb', 'en-us'], blank: 'blank', then: 'then'},
    nb: {name: 'Norwegian', locales: ['nb-no', 'no-no'], blank: 'tomrom', then: 'deretter'},
    sv: {name: 'Swedish', locales: ['sv-se'], blank: 'lucka', then: 'sedan'},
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
    const exact = localVoices.find(v => normalizeTag(v.lang) === tag);
    const regional = group.locales.map(locale => localVoices.find(v => normalizeTag(v.lang) === locale)).find(Boolean);
    return exact || regional || localVoices.find(v => family(v.lang) === key);
  }
  function voices(updateStatus = true){
    if(!supported)return;
    localVoices=synth.getVoices().filter(v=>v.localService && Object.hasOwn(voiceGroups, family(v.lang)));
    for(const b of readButtons)b.disabled=!matchVoice('en-GB');
    if(updateStatus && mode==='idle') {
      status(localVoices.length && (classroom || matchVoice('en-GB'))
        ? 'Choose a read-aloud button. Reading is optional.'
        : classroom ? 'Install a Norwegian, Swedish or English reading voice to listen. Written instructions are available.'
          : 'No installed English reading voice is available yet. You can still read every task on screen.');
    }
  }
  function speak(title,getText,language='en-GB'){
    stop();
    voices(false);
    const key = family(language);
    const group = Object.hasOwn(voiceGroups, key) ? voiceGroups[key] : voiceGroups.en;
    const voice = matchVoice(language);
    const body=getText().replace(/_{2,}/g,` ${group.blank} `).replace(/\s*→\s*/g,`, ${group.then} `).replace(/\s+/g,' ').trim();
    controls.text.textContent=body;
    controls.text.setAttribute('lang', language);
    if(!voice){
      status(`No installed ${group.name} reading voice is available. You can still read the task on screen.`);
      return;
    }
    const token=serial;
    const u=new SpeechSynthesisUtterance(body);current=u;u.voice=voice;u.lang=voice.lang;u.rate=Number(controls.rate.value);
    mode='reading';controls.pause.disabled=false;controls.stop.disabled=false;status(`Reading: ${title}.`);
    u.onend=()=>{if(token!==serial)return;idle();status('Reading finished. You can read this task again.');};
    u.onerror=e=>{if(token!==serial)return;idle();status(e.error==='not-allowed'?'Reading was blocked by the browser. Try the read button again, or use the written task.':'The device could not read this task. Use the written instructions or try again.');};
    try{synth.speak(u);}catch(e){idle();status('Reading is unavailable on this device. All written tasks remain available.');}
  }
  function button(anchor,title,getText,label='Read task aloud'){
    const b=document.createElement('button');b.type='button';b.className='read-task';b.textContent=label;b.setAttribute('aria-label',`${label}: ${title}`);b.disabled=!supported;b.onclick=()=>speak(title,getText);anchor.after(b);readButtons.push(b);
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
  controls.pause.onclick=()=>{
    if(mode==='reading'){synth.pause();mode='paused';controls.pause.textContent='Resume reading';status('Reading paused. Choose Resume reading to continue.');}
    else if(mode==='paused'){synth.resume();mode='reading';controls.pause.textContent='Pause reading';status('Reading resumed.');}
  };
  controls.stop.onclick=()=>stop();
  controls.rate.onchange=()=>{if(mode!=='idle')stop('Reading speed changed. Choose the task’s read button to restart at this speed.');};
  document.addEventListener('taskchange',()=>stop());
  document.addEventListener('bq-read',e=>{if(!supported){status('Read-aloud is not supported in this browser. The task text is available on screen.');return;}const d=e.detail;if(d&&typeof d.title==='string'&&typeof d.text==='string')speak(d.title,()=>d.text,typeof d.language==='string' ? d.language : 'en-GB');});
  // Stop speech before an overlay or a different selected question changes context.
  for(const id of ['pause','teacher','reset','question','starter'])byId(id)?.addEventListener(['question','starter'].includes(id)?'change':'click',()=>stop());
  window.addEventListener('pagehide',()=>stop());
  if(supported){synth.addEventListener('voiceschanged',()=>voices());voices();}
  else status('Read-aloud is not supported in this browser. All task descriptions and questions remain available as text.');
})();
