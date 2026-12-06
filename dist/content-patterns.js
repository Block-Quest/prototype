(function(root){'use strict';
const clean=s=>s.replace(/\s+/g,' ').trim();
function analyze(source){
 // Dated curriculum events are stronger evidence than incidental numbers in copied pages.
 // Keep the first event for a repeated year so chronological positions stay unambiguous.
 const events=[...source.matchAll(/^[ \t]*(?:[-*•][ \t]+)?(?:(\d{3,4})|(?:\d{1,2}[-/]\d{1,2}[-/](\d{4})))[ \t]*[:–—-][ \t]*([^\n]+)/gm)].map(m=>({year:Number(m[1]||m[2]),label:clean((m[1]||m[2])+' '+m[3]).slice(0,180)}));
 const dated=[...new Map(events.slice().reverse().map(e=>[e.year,e])).values()];
 if(dated.length>=2)return {kind:'timeline',reason:'Dated events fit a bridge built in chronological order.',units:dated.sort((a,b)=>a.year-b.year).slice(0,4)};

 const arithmeticSource=source.replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b|\b\d{4}[ \t]*[-–—][ \t]*\d{4}\b/g,(date,offset)=>source.slice(offset+date.length).trimStart().startsWith('=')?date:' '.repeat(date.length));
 const eqs=[...arithmeticSource.matchAll(/(?<![\d.])(-?\d+(?:\.\d+)?)\s*([+\-−*×\/÷])\s*(-?\d+(?:\.\d+)?)(?:\s*=\s*(-?\d+(?:\.\d+)?))?(?![\d.])/g)];
 if(eqs.length){const units=eqs.slice(0,3).map(m=>{const a=Number(m[1]),b=Number(m[3]),op=m[2];const after=source.slice(m.index+m[0].length).trimStart();const value=op==='+'?a+b:op==='-'||op==='−'?a-b:op==='*'||op==='×'?a*b:b!==0?a/b:NaN;if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>999||b>999||!Number.isInteger(value)||value<0||value>999||m[4]!==undefined&&Number(m[4])!==value||m[4]===undefined&&after.startsWith('='))throw Error('This equation needs teacher review. The local mock supports correct nonnegative whole-number arithmetic with operands and results from 0 to 999.');return {equation:`${a} ${op} ${b}`,code:String(value)};});return {kind:'equations',reason:'Whole-number arithmetic can form a bridge of completed equation foundations.',units};}

 const effects=[];for(const line of source.split(/[.!?\n]+/)){let m=clean(line).match(/^(.{2,100}?)\s+(?:causes|leads to|results in)\s+(.{2,160})$/i);if(m)effects.push({term:m[1],definition:m[2]});else {m=clean(line).match(/^(.{2,160}?)\s+because\s+(.{2,100})$/i);if(m)effects.push({term:m[2],definition:m[1]});}}
 if(effects.length)return {kind:'effects',reason:'Cause-and-effect links fit connected stepping stones.',units:uniquePairs(effects)};
 const pairs=[];for(const line of source.split(/[\n.!?]+/)){const m=clean(line).match(/^([^:#]{1,65}?)\s*(?::|=|→|—|\bmeans\b|\brefers to\b)\s*(.{3,160})$/i);if(m)pairs.push({term:clean(m[1]),definition:clean(m[2])});}
 if(pairs.length)return {kind:'vocabulary',reason:'Explicit terms and definitions fit labelled ingredients in a crafting forge.',units:uniquePairs(pairs)};
 const sentences=(source.match(/[^.!?\n]+[.!?]?/g)||[]).map(clean).filter(s=>!s.startsWith('#')&&s.length>8);
 const units=[],used=new Set();for(const line of sentences){const words=line.match(/[\p{L}]+(?:[-’'][\p{L}]+)*/gu)||[];const word=words.find(w=>w.length>=4&&w.length<=30&&!used.has(w.toLowerCase())&&!['this','that','with','from','have','will','they','there','their','into','when','then','which'].includes(w.toLowerCase()));if(!word)continue;used.add(word.toLowerCase());const at=line.indexOf(word),start=Math.max(0,at-100),excerpt=line.slice(start,start+450);units.push({term:word,definition:excerpt.replace(word,'___')});if(units.length===3)break;}
 if(!units.length)throw Error('Add a short explanatory sentence, term: definition pairs, dated events, cause-and-effect links or a whole-number equation.');
 return {kind:'language',reason:'Source sentences fit inscribed bridge gaps. This fallback checks wording in the source, not deeper subject mastery.',units};
}
function uniquePairs(items){const a=new Set(),b=new Set();return items.filter(i=>{const x=i.term.toLowerCase(),y=i.definition.toLowerCase();if(a.has(x)||b.has(y))return false;a.add(x);b.add(y);return true;}).slice(0,4);}

const api={analyze};root.BQPatterns=api;if(typeof module!=='undefined')module.exports=api;})(globalThis);
