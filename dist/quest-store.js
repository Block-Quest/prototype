(function(root){
'use strict';const Model=root.BQModel||(typeof require==='function'?require('./quest-model.js'):null);const KEY='blockquest:lms:v1';const empty=()=>({version:1,role:'student',activeQuest:null,quests:[],notifications:[],progress:{},builder:{subject:'English',topic:'Grammar',title:'',text:''}});const clone=x=>JSON.parse(JSON.stringify(x));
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
 setRole(role){if(!['teacher','student'].includes(role))throw Error('Invalid role.');this.commit(d=>{d.role=role;});}
 setBuilder(builder){this.commit(d=>d.builder={subject:String(builder.subject||'').slice(0,80),topic:String(builder.topic||'').slice(0,80),title:String(builder.title||'').slice(0,100),text:String(builder.text||'').slice(0,20000)});}
 home(){this.commit(d=>{d.activeQuest=null;});}
}
const api={QuestStore,KEY,decode};root.BQStore=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
