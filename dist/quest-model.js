(function(root){
'use strict';
const Config=root.BQConfig||(typeof require==='function'?require('./game-config.js'):null);
const SUBJECTS = {
  English: ['Grammar', 'Reading', 'Writing'],
  Norwegian: ['Grammar', 'Reading', 'Writing'],
  Swedish: ['Grammar', 'Reading', 'Writing'],
  Math: ['Division', 'Fractions', 'Multiplication'],
  'Natural Science': ['Ecology', 'Matter', 'Energy'],
  'Social Studies & Economics': ['Politics', 'Democracy', 'Economics'],
  History: ['Historical sources', 'Timelines'],
  Geography: ['Maps', 'Climate', 'Population'],
  'Religion & Ethics': ['World religions', 'Ethics'],
  Spanish: ['Vocabulary', 'Grammar'],
  German: ['Vocabulary', 'Grammar'],
  French: ['Vocabulary', 'Grammar'],
  'Art & Design': ['Colour', 'Composition'],
  Music: ['Rhythm', 'Melody'],
  'Physical Education & Health': ['Training', 'Health'],
  'Technology & Programming': ['Algorithms', 'Digital design'],
};
const LANGUAGES = Object.freeze({
  'en-GB': 'English (UK)', 'en-US': 'English (US)', 'nb-NO': 'Norsk (Bokmål)',
  'sv-SE': 'Svenska', 'da-DK': 'Dansk', 'de-DE': 'Deutsch',
  'es-ES': 'Español', 'uk-UA': 'Українська', ar: 'العربية',
});
function questLanguage(value) {
  const tag = typeof value === 'string' ? value.trim().replaceAll('_', '-').toLowerCase() : '';
  if (tag === 'en-us') return 'en-US';
  const base = tag.split('-')[0];
  return Object.keys(LANGUAGES).find(locale => locale.split('-')[0] === (base === 'no' ? 'nb' : base)) || 'en-GB';
}
function validCategory(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 80 && !/[\u0000-\u001f\u007f]/.test(value);
}
const BUILTIN={language:'en-GB',id:'original-adventure',title:'The missing bridge',subject:'English',topic:'Grammar',generator:'original',status:'published',description:'The original adventure: irregular verbs, a workshop and room to wonder.'};
function text(v,name,max=20000){if(typeof v!=='string'||!v.trim()||v.length>max)throw Error(`${name} is missing or too long.`);return v.trim();}
function validate(q){
 if(!q||![1,2,3].includes(q.version))throw Error('This quest format is not supported.');
 const clean={version:q.version,language:questLanguage(q.language),id:text(q.id,'Quest ID',100),title:text(q.title,'Title',100),subject:text(q.subject,'Class',80),topic:text(q.topic,'Topic',80),generator:['mock','offline','llm'].includes(q.generator)?q.generator:'original',status:q.status==='published'?'published':'draft',source:text(q.source,'Material'),intro:text(q.intro,'Introduction',2000),guide:{title:text(q.guide?.title,'Guide title',150),text:text(q.guide?.text,'Guide text',3000),example:text(q.guide?.example,'Guide example',3000)},createdAt:text(q.createdAt,'Created date',100)};
 if(!validCategory(q.subject)||!validCategory(q.topic))throw Error('Enter a subject and topic.');
 if(!/^[a-zA-Z0-9_-]+$/.test(clean.id)||clean.id===BUILTIN.id||['__proto__','constructor','prototype'].includes(clean.id))throw Error('Invalid quest ID.');
 if(!Array.isArray(q.tasks)||q.tasks.length<1||q.tasks.length>10)throw Error('A quest needs 1–10 tasks.');
 const ids=new Set();clean.tasks=q.tasks.map(t=>{const x={id:text(t.id,'Task ID',80),type:t.type,title:text(t.title,'Task title',150),prompt:text(t.prompt,'Question',3000),hint:text(t.hint,'Hint',1500),explanation:text(t.explanation,'Feedback',2000)};if(!/^[a-zA-Z0-9_-]+$/.test(x.id)||ids.has(x.id))throw Error('Task IDs must be unique.');ids.add(x.id);
 if(q.version>=2&&t.type!=='game')throw Error('New quests must use game-world challenges.');
 if(t.type==='game'&&q.version===3){x.gameConfig=Config.validate(t.gameConfig,clean.source);}
 else if(t.type==='game'){
 if(!['bridge','craft','lock','path'].includes(t.mechanic))throw Error('Unsupported game mechanic.');x.mechanic=t.mechanic;x.narrative=text(t.narrative,'Scene story',1500);x.success=text(t.success,'World outcome',1000);x.selectionReason=text(t.selectionReason,'Mechanic selection',1000);
 if(t.mechanic==='lock'){x.equation=text(t.equation,'Equation',100);x.code=text(t.code,'Lock code',3);if(!/^\d{1,3}$/.test(x.code))throw Error('Lock code must be 1–3 digits.');}
 else{if(!Array.isArray(t.items)||t.items.length<1||t.items.length>8||!Array.isArray(t.slots)||t.slots.length<1||t.slots.length>4)throw Error('Invalid world items or destinations.');const itemIds=new Set();x.items=t.items.map(i=>{const id=text(i.id,'Item ID',60);if(!/^[a-zA-Z0-9_-]+$/.test(id)||itemIds.has(id))throw Error('Invalid item ID.');itemIds.add(id);return {id,label:text(i.label,'Item label',200)};});x.slots=t.slots.map(v=>text(v,'World inscription',900));if(!Array.isArray(t.solution)||t.solution.length!==x.slots.length||new Set(t.solution).size!==t.solution.length||t.solution.some(id=>!itemIds.has(id)))throw Error('Invalid world solution.');x.solution=t.solution.slice();}
 }
 else if(t.type==='choice'){if(!Array.isArray(t.options)||t.options.length<2||t.options.length>6)throw Error('Choose 2–6 options.');x.options=t.options.map(v=>text(v,'Option',1000));if(!Number.isInteger(t.answer)||t.answer<0||t.answer>=x.options.length)throw Error('Invalid answer index.');x.answer=t.answer;}
 else if(t.type==='short-answer')x.answer=text(t.answer,'Answer',300);
 else if(t.type==='reflection'){x.perspectives=(t.perspectives||[]).slice(0,3).map(v=>text(v,'Perspective',1000));}
 else throw Error('Unsupported task type.');return x;});
 if(!Array.isArray(q.selfCheck)||!q.selfCheck.length||q.selfCheck.length>6)throw Error('Add 1–6 self-check skills.');clean.selfCheck=q.selfCheck.map(v=>text(v,'Self-check skill',300));return clean;
}
const api={SUBJECTS,LANGUAGES,questLanguage,validCategory,BUILTIN,validate};root.BQModel=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
