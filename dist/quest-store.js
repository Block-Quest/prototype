(function(root){
'use strict';const Model=root.BQModel||(typeof require==='function'?require('./quest-model.js'):null);const KEY='blockquest:lms:v1';const empty=()=>({version:1,role:'student',activeQuest:null,quests:[],notifications:[],progress:{},retries:{},builder:{subject:'English',language:'en-GB',topic:'Grammar',title:'',text:''}});const clone=x=>JSON.parse(JSON.stringify(x));
const conceptLabels = {
  sequence: 'Sequencing',
  grammar: 'Grammar',
  timeline: 'Chronology',
  equation: 'Equations',
  cause_effect: 'Cause and effect',
  definitions: 'Definitions',
  vocabulary: 'Vocabulary',
  translations: 'Translation',
  key_facts: 'Key facts',
};
const legacyConcepts = {
  bridge: 'Sequencing and sentence structure',
  craft: 'Vocabulary and definitions',
  lock: 'Arithmetic',
  path: 'Cause and effect',
};
function obstacleCount(task) {
  if (task?.type !== 'game') return 0;
  if (task.gameConfig) return task.gameConfig.puzzle.targets.length;
  return task.mechanic === 'lock' ? 1 : task.slots.length;
}
function readRetries(data, questId, task) {
  const values = data.retries?.[questId]?.[task.id];
  const counts = {};
  for (let index = 0; index < obstacleCount(task); index++) {
    const count = values?.[index];
    if (Number.isSafeInteger(count) && count > 0) counts[index] = count;
  }
  return counts;
}
function decode(raw){const d=JSON.parse(raw);if(!d||d.version!==1||!['teacher','student'].includes(d.role)||!Array.isArray(d.quests)||d.quests.length>50||!Array.isArray(d.notifications)||d.notifications.length>100||!d.progress||typeof d.progress!=='object')throw Error('Invalid saved data.');d.quests=d.quests.map(Model.validate);if(new Set(d.quests.map(q=>q.id)).size!==d.quests.length)throw Error('Duplicate quests.');
 for(const n of d.notifications)if(typeof n.questId!=='string'||typeof n.read!=='boolean'||!d.quests.some(q=>q.id===n.questId&&q.status==='published'))throw Error('Invalid assignment.');
 const base=empty();return {...base,...d,role:d.role,activeQuest:typeof d.activeQuest==='string'?d.activeQuest:null,builder:{...base.builder,...(d.builder||{})}};
}
class QuestStore{
 constructor(storage){this.storage=storage;this.data=empty();this.problem='';this.ephemeral=false;try{const raw=storage.getItem(KEY);if(raw)this.data=decode(raw);}catch(e){this.problem='Saved LMS data could not be read. It has not been overwritten. Download a backup or choose temporary mode.';}}
 commit(change){if(this.problem&&!this.ephemeral)throw Error(this.problem);const next=clone(this.data);change(next);if(!this.ephemeral){try{this.storage.setItem(KEY,JSON.stringify(next));}catch(e){throw Error('Saving failed. Your previous saved data is unchanged. Free browser storage or choose temporary mode.');}}this.data=next;}
 temporary(){this.ephemeral=true;this.problem='';}
 reset(){try{this.storage.removeItem(KEY);}catch(e){throw Error('Could not clear saved LMS data.');}this.problem='';this.data=empty();this.ephemeral=false;}
 saveDraft(quest){const q=Model.validate(quest);this.commit(d=>{const old=d.quests.find(v=>v.id===q.id);if(old?.status==='published')throw Error('Published quests cannot be edited. Generate a new draft instead.');if(!old&&d.quests.length>=50)throw Error('This browser can hold up to 50 quests.');d.quests=d.quests.filter(v=>v.id!==q.id);d.quests.push({...q,status:'draft'});});return q;}
 publish(id){this.commit(d=>{const q=d.quests.find(v=>v.id===id);if(!q)throw Error('Draft not found.');if(q.status==='published')return;q.status='published';d.notifications.push({questId:id,read:false,createdAt:new Date().toISOString()});});}
 launch(id){this.commit(d=>{if(id!==Model.BUILTIN.id&&!d.quests.some(q=>q.id===id&&q.status==='published'))throw Error('Publish this quest before launching it.');d.activeQuest=id;d.role='student';for(const n of d.notifications)if(n.questId===id)n.read=true;});}
 progress(id){const raw=this.data.progress[id];if(!raw||typeof raw!=='object')return {answers:{},completed:[],step:0,selfCheck:[]};return clone({answers:raw.answers&&typeof raw.answers==='object'?raw.answers:{},completed:Array.isArray(raw.completed)?raw.completed:[],step:Number.isInteger(raw.step)?raw.step:0,selfCheck:Array.isArray(raw.selfCheck)?raw.selfCheck:[]});}
 saveProgress(id,value){const q=this.data.quests.find(q=>q.id===id);if(!q)throw Error('Quest not found.');const done=(value.completed||[]).filter(v=>q.tasks.some(t=>t.id===v));this.commit(d=>d.progress[id]={answers:value.answers||{},completed:[...new Set(done)],step:Math.min(q.tasks.length+1,Math.max(0,value.step||0)),selfCheck:value.selfCheck||[]});}
 retryCounts(questId, taskId) {
   const quest = this.data.quests.find(item => item.id === questId);
   const task = quest?.tasks.find(item => item.id === taskId);
   return task ? readRetries(this.data, questId, task) : {};
 }
 recordFailure(questId, taskId, index) {
   let count;
   this.commit(data => {
     const quest = data.quests.find(item => item.id === questId && item.status === 'published');
     const task = quest?.tasks.find(item => item.id === taskId);
     if (!Number.isInteger(index) || index < 0 || index >= obstacleCount(task)) {
       throw Error('This obstacle does not belong to an assigned quest.');
     }
     const counts = readRetries(data, questId, task);
     count = counts[index] || 0;
     const saved = data.progress[questId]?.answers?.[taskId];
     if (saved?.done === true || (Array.isArray(saved?.placed) && saved.placed.includes(index))) return;

     count = Math.min(Number.MAX_SAFE_INTEGER, count + 1);
     if (!data.retries || typeof data.retries !== 'object' || Array.isArray(data.retries)) data.retries = {};
     const questRetries = data.retries[questId];
     data.retries[questId] = {
       ...questRetries,
       [taskId]: {...counts, [index]: count},
     };
   });
   return count;
 }
 retrySummary() {
   const groups = new Map();
   for (const quest of this.data.quests) {
     if (quest.status !== 'published') continue;
     for (const task of quest.tasks) {
       const counts = Object.values(readRetries(this.data, quest.id, task));
       if (!counts.length) continue;
       const concept = conceptLabels[task.gameConfig?.conceptType] || legacyConcepts[task.mechanic];
       const key = JSON.stringify([quest.subject, quest.topic, concept]);
       if (!groups.has(key)) {
         groups.set(key, {subject: quest.subject, topic: quest.topic, concept, retries: 0, obstacles: 0, quests: new Set()});
       }
       const row = groups.get(key);
       row.retries += counts.reduce((total, count) => total + count, 0);
       row.obstacles += counts.length;
       row.quests.add(quest.id);
     }
   }
   return [...groups.values()]
     .map(row => ({...row, quests: row.quests.size}))
     .sort((a, b) => b.retries - a.retries || a.concept.localeCompare(b.concept) ||
       a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic));
 }
 setRole(role){if(!['teacher','student'].includes(role))throw Error('Invalid role.');this.commit(d=>{d.role=role;});}
 setBuilder(builder){this.commit(d=>d.builder={language:Model.questLanguage(builder.language),subject:String(builder.subject||'').slice(0,80),topic:String(builder.topic||'').slice(0,80),title:String(builder.title||'').slice(0,100),text:String(builder.text||'').slice(0,20000)});}
 home(){this.commit(d=>{d.activeQuest=null;});}
}
const SESSION_KEY = 'blockquest:classroom-session';
const validJoinCode = code => typeof code === 'string' && /^[A-HJ-NP-Z2-9]{6}$/.test(code);

class ClassroomStore {
  constructor({fetchRequest = (...args) => root.fetch(...args), sessionStorage, onSync = () => {}} = {}) {
    this.fetchRequest = fetchRequest;
    this.storage = sessionStorage;
    this.onSync = onSync;
    this.active = null;
    this.pending = null;
    this.sending = false;
    this.requiresJoin = false;
    this.accessCode = '';
  }
  async request(action, data = {}, token, options = {}) {
    const response = await this.fetchRequest('/api/classroom', {
      method: 'POST',
      cache: 'no-store',
      headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})},
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({action, ...data}),
      ...options,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = Error(result.error || 'Classroom service is temporarily unavailable.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  savedSession() {
    try {
      const value = JSON.parse(this.storage?.getItem(SESSION_KEY) || 'null');
      if (validJoinCode(value?.joinCode) && /^[A-Za-z0-9_-]{43}$/.test(value.token)) return value;
    } catch {}
    return null;
  }
  remember(session) {
    try { this.storage?.setItem(SESSION_KEY, JSON.stringify(session)); } catch {}
  }
  lock() { this.accessCode = ''; }
  publish(quest) {
    const gameConfig = {...quest.tasks[0].gameConfig};
    delete gameConfig.evidence;
    delete gameConfig.selectionReason;
    return this.request('publish', {
      title: quest.title, subject: quest.subject, topic: quest.topic, language: quest.language, publishId: quest.id.slice(6), gameConfig,
    }, this.accessCode);
  }
  list(signal) { return this.request('list', {}, this.accessCode, {signal}); }
  dashboard(joinCode, signal) { return this.request('dashboard', {joinCode}, this.accessCode, {signal}); }
  async join(joinCode) {
    if (!validJoinCode(joinCode)) throw Error('Enter the six-character classroom join code.');
    if (this.active?.joinCode === joinCode && !this.requiresJoin) return this.active;
    if (this.pending || this.sending) {
      await this.flush();
      if (this.pending || this.sending) throw Error('Your current progress is still syncing. Try again shortly.');
    }
    const saved = this.savedSession();
    let result, previous, token;
    if (!this.requiresJoin && saved?.joinCode === joinCode) {
      try {
        result = await this.request('resume', {joinCode}, saved.token);
        previous = saved.progress;
        token = saved.token;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    if (!result) {
      result = await this.request('join', {joinCode});
      token = result.token;
    }

    const steps = result.quest.game_config.puzzle.targets.length;
    const completed = Boolean(result.completed || previous?.completed);
    const progress = {
      currentStage: Math.max(result.current_stage || 0, previous?.currentStage || 0),
      retriesByStep: Array.from({length: steps}, (_, index) =>
        Math.max(result.retries_by_step?.[index] || 0, previous?.retriesByStep?.[index] || 0)),
      completed,
      placed: completed ? Array.from({length: steps}, (_, index) => index) :
        (previous?.placed || []).filter(index => Number.isInteger(index) && index >= 0 && index < steps),
    };
    this.active = {joinCode, token, callsign: result.callsign, quest: result.quest, progress};
    this.requiresJoin = false;
    this.remember({joinCode, token, progress});
    this.onSync('');
    if (previous) this.update(progress);
    return this.active;
  }
  update(progress) {
    if (!this.active || this.requiresJoin) return;
    const {joinCode, token} = this.active;
    const previous = this.active.progress;
    const next = {
      ...progress,
      currentStage: Math.max(previous.currentStage, progress.currentStage),
      completed: previous.completed || progress.completed,
    };
    this.active.progress = next;
    this.remember({joinCode, token, progress: next});
    const {currentStage, retriesByStep, completed} = next;
    this.pending = {joinCode, token, currentStage, retriesByStep, completed};
    if (!this.retryTimer) void this.flush();
  }
  async flush() {
    if (this.sending || !this.pending) return;
    root.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.sending = true;
    const {token, ...progress} = this.pending;
    this.pending = null;
    try {
      await this.request('progress', progress, token, {keepalive: true});
      this.onSync('Progress synced.');
    } catch (error) {
      if ([401, 404].includes(error.status)) {
        this.pending = null;
        this.requiresJoin = true;
        this.onSync(error.message);
      } else {
        this.pending ??= {token, ...progress};
        this.onSync('Progress is saved in this tab. The classroom will sync when it reconnects.');
        this.retryTimer = root.setTimeout(() => void this.flush(), 5000);
      }
    } finally {
      this.sending = false;
    }
    if (!this.retryTimer && this.pending) void this.flush();
  }
}

const api={QuestStore,ClassroomStore,validJoinCode,conceptLabels,KEY,decode};root.BQStore=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
