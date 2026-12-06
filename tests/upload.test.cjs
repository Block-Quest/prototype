const {test}=require('node:test'),assert=require('node:assert/strict');
const U=require('../dist/curriculum-upload.js');
const file=(text,name='lesson.md')=>({name,size:Buffer.byteLength(text),text:async()=>text});
test('supported uploaded text generates a playable quest',async()=>{
 const G=require('../dist/quest-generator.js');const text=await U.readFile(file('# Democracy\n1814: Constitution adopted\n1913: Women gain voting rights\nGina Krog (1847-1916)'));
 const q=G.generate({text,subject:'Social Economics',topic:'Democracy'});assert.equal(q.tasks[0].gameConfig.template,'bridge_builder');
});
test('empty, binary, oversized and unsupported files produce actionable errors',async()=>{
 for(const [input,pattern] of [[file('  '),/empty/i],[file('hello\0world'),/plain text/i],[{...file('text'),size:102401},/100 KB/i],[file('x'.repeat(20001)),/20,000/i],[file('text','lesson.pdf'),/PDF|paste|txt/i]])await assert.rejects(U.readFile(input),pattern);
});
test('file load blocks generation until complete and always clears pending',async()=>{
 let finish,received;const pending=[];const importer=U.createImporter({applyText:t=>received=t,onPending:v=>pending.push(v),onStatus:()=>{}});
 const promise=importer.load({...file('ignored'),text:()=>new Promise(r=>finish=r)});assert.equal(importer.pending,true);assert.equal(received,undefined);finish('Heat causes ice to melt.');await promise;assert.equal(received,'Heat causes ice to melt.');assert.equal(importer.pending,false);assert.deepEqual(pending,[true,false]);
});
test('newer file selection and manual edits cannot be overwritten by a stale read',async()=>{
 let finish;const applied=[];const importer=U.createImporter({applyText:t=>applied.push(t),onPending:()=>{},onStatus:()=>{}});
 const first=importer.load({...file('old'),text:()=>new Promise(r=>finish=r)});await importer.load(file('new material'));finish('old material');await first;assert.deepEqual(applied,['new material']);
 const second=importer.load({...file('old'),text:()=>new Promise(r=>finish=r)});importer.edited();finish('overwriting text');await second;assert.deepEqual(applied,['new material']);assert.equal(importer.pending,false);
});
test('read failure restores generation controls and reports beside the form',async()=>{
 let status;const importer=U.createImporter({applyText:()=>assert.fail('should not apply'),onPending:()=>{},onStatus:(text,error)=>status={text,error}});
 await importer.load({...file('material'),text:async()=>{throw Error('disk error')}});assert.equal(importer.pending,false);assert.equal(status.error,true);assert.match(status.text,/read|paste/i);
});
test('text decoding removes a UTF-8 BOM and normalises line endings',async()=>assert.equal(await U.readFile(file('\ufeffhei: hello\r\ntakk: thank you')),'hei: hello\ntakk: thank you'));
test('native File bytes preserve Norwegian characters through quest generation',async()=>{
const G=require('../dist/quest-generator.js');const input=new File(['1814: Grunnloven vedtas\r\n1913: Kvinner får stemmerett\r\nGina Krog (1847-1916)'],'demokrati.TXT',{type:'text/plain'});
const text=await U.readFile(input);const q=G.generate({text,subject:'Social Economics',topic:'Democracy'});assert.match(q.source,/får stemmerett/);assert.equal(q.tasks[0].gameConfig.conceptType,'timeline');
});
test('older file implementations use the local FileReader fallback',async()=>{
const previous=global.FileReader;global.FileReader=class{readAsText(){this.result='hei: hello';queueMicrotask(()=>this.onload());}};try{assert.equal(await U.readFile({name:'lesson.txt',size:10}),'hei: hello');}finally{if(previous===undefined)delete global.FileReader;else global.FileReader=previous;}
});
