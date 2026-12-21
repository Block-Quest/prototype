(function(root){
'use strict';const C=root.BQConfig||(typeof require==='function'?require('./game-config.js'):null),Patterns=root.BQPatterns||(typeof require==='function'?require('./content-patterns.js'):null);
async function generate(input, {signal, accessCode} = {}) {
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text || text.length > 20000 || text.includes('\0')) {
    throw Error('Provide 1–20,000 characters of plain lesson text.');
  }
  const offline = () => {
    signal?.throwIfAborted();
    return {...parseMaterial({...input, text}), generator: 'offline'};
  };
  if (root.location?.protocol === 'file:' || root.navigator?.onLine === false) return offline();

  let response;
  try {
    response = await root.fetch(accessCode ? '/api/generate-quest' : '/api/quests/generate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(accessCode && {Authorization: 'Bearer ' + accessCode})},
      body: JSON.stringify({subject: input.subject, topic: input.topic, ...(input.language && {language: input.language}), text}),
      signal,
    });
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError') throw error;
    return offline();
  }
  // An older static host may not have the route yet.
  if (response.status === 404 || response.status === 405) return offline();
  const result = await response.json();
  if (response.status === 503 && result.code === 'llm_unavailable') return offline();
  if (!response.ok) throw Error(result.error || 'Quest generation failed. Try again.');
  return {...parseLLMResponse(result, text), generator: 'llm'};
}

function parseLLMResponse(raw,source){if(typeof raw==='string'&&raw.length>60000)throw Error('Parser response is too large.');const r=typeof raw==='string'?JSON.parse(raw):raw;if(!r||Object.keys(r).length!==1||!r.gameConfig)throw Error('Parser must return only {gameConfig}.');return {gameConfig:C.validate(r.gameConfig,source)};}
function parseMaterial(input){const source=typeof input.text==='string'?input.text.trim():'';if(!source||source.length>20000)throw Error('Paste 1–20,000 characters of source material.');const a=Patterns.analyze(source);let template,conceptType,units=a.units;
 if(a.kind==='equations'){template='bridge_builder';conceptType='equation';units=[...new Map(units.map(u=>[u.code,u])).values()];}
 else if(a.kind==='timeline'){template='bridge_builder';conceptType='timeline';}
 else if(a.kind==='effects'){template='circuit_breaker';conceptType='cause_effect';}
 else if(a.kind==='vocabulary'){const definitions=/\b(?:means|refers to)\b/i.test(source);template=definitions?'circuit_breaker':'signal_decoder';conceptType=definitions?'definitions':/[=→—]/.test(source)?'translations':'vocabulary';}
 else{template='bridge_builder';conceptType='grammar';}
 const pieces=units.map((u,i)=>({id:'piece-'+i,label:conceptType==='timeline'?u.label:conceptType==='equation'?u.code:u.term}));const targets=units.map((u,i)=>({id:'node-'+i,inscription:conceptType==='timeline'?['Earliest recorded event','Next event','Then','Latest event'][i]:conceptType==='equation'?u.equation+' = ___':u.definition}));
 // Spare numbered components provide genuine arithmetic placement, not a preselected result.
 if(conceptType==='equation'){const labels=new Set(pieces.map(p=>p.label));for(const n of [Number(units[0].code)+1,Number(units[0].code)+2])if(!labels.has(String(n))&&pieces.length<8){labels.add(String(n));pieces.push({id:'spare-'+n,label:String(n)});}}
 const missions={bridge_builder:{title:'Crossing at Sector Seven',briefing:'The last survey team lost contact beyond the chasm. Reassemble the crossing from the recovered data and reach their outpost.',objective:conceptType==='timeline'?'Move the dated supply blocks into chronological order along the crossing.':conceptType==='equation'?'Move numbered power blocks onto the equation foundations to stabilise the crossing.':'Move the recovered word blocks into the inscribed gaps to stabilise the crossing.',success:'Crossing secured. Your explorer reaches the survey outpost.',nextSector:'Survey outpost'},circuit_breaker:{title:'The Silent Relay',briefing:'A blast door blocks the route to an abandoned relay station. Reconnect its labelled terminals using the recovered field notes.',objective:'Drag a cable from each source terminal to its connected meaning or effect. Each correct circuit restores part of the door power.',success:'Relay power restored. The blast door slides open.',nextSector:'Relay station'},signal_decoder:{title:'The Unmarked Transmission',briefing:'A fragmented transmission points to an unmapped sector. Recover its meaning by fitting the labelled cryptographic keys into the decoding console.',objective:'Move each cryptographic key into the console port with its matching transmission fragment.',success:'Transmission decoded. The next map sector unlocks.',nextSector:'Unmapped sector'}};
 const reason=template==='bridge_builder'?`${conceptType} content maps to physical bridge foundations.`:template==='circuit_breaker'?`${conceptType} relationships map to source-to-destination power circuits.`:`${conceptType} pairs map to cryptographic keys and transmission fragments.`;
 const quote=source.slice(0,Math.min(1800,source.length)).trim();const c={schemaVersion:1,template,ageRange:[13,16],conceptType,selectionReason:reason+' Offline generation uses explicit patterns. Review the solution before assigning.',mission:missions[template],puzzle:{pieces:pieces.slice().reverse(),targets,solution:units.map((u,i)=>({pieceId:'piece-'+i,targetId:'node-'+i}))},evidence:[{quote,concept:conceptType}],hint:units.map((u,i)=>`${targets[i].inscription} → ${conceptType==='timeline'?u.label:conceptType==='equation'?u.code:u.term}`).join(' · ').slice(0,1500)};
 return {gameConfig:C.validate(c,source)};
}
const api={generate,parseLLMResponse,parseMaterial};root.BQParser=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
