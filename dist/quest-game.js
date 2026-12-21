(function(root){
'use strict';
function initial(t,saved){const s=saved&&typeof saved==='object'?saved:{};const digits=Array.from({length:t.mechanic==='lock'?t.code.length:0},(_,i)=>Number.isInteger(s.digits?.[i])&&s.digits[i]>=0&&s.digits[i]<=9?s.digits[i]:0);const placed=[...new Set(Array.isArray(s.placed)?s.placed:[])].filter(i=>Number.isInteger(i)&&i>=0&&i<(t.slots?.length||0));return {placed,digits,done:t.mechanic==='lock'?s.done===true&&digits.join('')===t.code:placed.length===(t.slots?.length||-1)};}
function place(t,s,index,id){const state=initial(t,s);if(state.placed.includes(index))return {correct:true,state,complete:state.done};if(!Number.isInteger(index)||index<0||!t.solution||index>=t.solution.length||t.solution[index]!==id)return {correct:false,state,complete:false};state.placed.push(index);state.done=state.placed.length===t.slots.length;return {correct:true,state,complete:state.done};}
function unlock(t,s){const state=initial(t,s);const correct=state.digits.join('')===t.code;state.done=correct;return {correct,state,complete:correct};}
const scannerClues = {
  sequence: [
    'Look for what has to happen before another step can begin.',
    'Find the prerequisites of this step. Look for an action that can happen after those prerequisites are met.',
  ],
  grammar: [
    'Read the whole inscription and decide what kind of word or form fits the gap.',
    'Look for time words and nearby helper verbs. Use those clues to rule out forms that do not fit.',
  ],
  timeline: [
    'Compare when the events took place, starting with their years.',
    'Use the neighbouring positions as time boundaries. Which date belongs between them, before them, or after them?',
  ],
  equation: [
    'Look at the operation symbol and work out what it asks you to do.',
    'Work through one operation at a time. Use the inverse operation to check your result before placing it.',
  ],
  cause_effect: [
    'Decide which event happens first and which change follows from it.',
    'Try saying “This happens because…” aloud. Keep pairs where the first event can explain the change.',
  ],
  definitions: [
    'Find the defining feature in the inscription and compare it with each term.',
    'Set aside broad similarities. Look for the one feature the definition says must be present.',
  ],
  vocabulary: [
    'Read the inscription for its main action, object or idea.',
    'Try each word in a short sentence that uses that idea. Rule out words that change the meaning.',
  ],
  translations: [
    'Focus on what the phrase means in context.',
    'Check the action, who is doing it and when it happens. Rule out translations that change one of those details.',
  ],
  key_facts: [
    'Identify the detail the inscription is looking for, such as a date, person, place or action.',
    'Find a sentence in the source that mentions both the subject and the detail you need.',
  ],
};

function scaffoldClue(task, failures) {
  if (failures < 2) return '';
  const fallback = {bridge: 'sequence', craft: 'vocabulary', lock: 'equation',
    path: 'cause_effect', circuit: 'cause_effect', decoder: 'vocabulary'};
  const clues = scannerClues[task.conceptType] || scannerClues[fallback[task.mechanic]] || scannerClues.key_facts;
  return clues[failures >= 4 ? 1 : 0];
}

function createScanner(world, task, {retryCounts = {}, onFailure, onRead}) {
  const doc = world.ownerDocument;
  const panel = doc.createElement('aside');
  panel.className = 'field-scanner';
  panel.hidden = true;
  const title = doc.createElement('strong');
  const body = doc.createElement('p');
  const listen = doc.createElement('button');
  listen.type = 'button';
  listen.className = 'waymark-read';
  listen.textContent = 'Read scanner clue aloud';
  listen.onclick = () => onRead(title.textContent, body.textContent, 'en-GB');
  panel.append(title, body, listen);
  const counts = {...retryCounts};
  let activeIndex = null;

  function show(index) {
    activeIndex = index;
    const label = task.mechanic === 'lock' ? 'Power lock' :
      task.mechanic === 'circuit' ? `Destination terminal ${index + 1}` :
      task.mechanic === 'decoder' ? `Console port ${index + 1}` : `Build position ${index + 1}`;
    title.textContent = `Field scanner · ${label}`;
    body.textContent = scaffoldClue(task, counts[index]);
    panel.hidden = false;
  }

  return {
    panel,
    failed(index) {
      try {
        counts[index] = onFailure ? onFailure(index) : (counts[index] || 0) + 1;
      } catch (error) {
        counts[index] = (counts[index] || 0) + 1;
        if (counts[index] >= 2) show(index);
        return ' ' + error.message + (counts[index] >= 2 ? ' A field scanner clue is available.' : '');
      }
      if (counts[index] < 2) return '';
      show(index);
      return counts[index] >= 4 ? ' The field scanner has a more specific clue.' : ' A field scanner clue is available.';
    },
    solved(index) {
      if (activeIndex === index) {
        activeIndex = null;
        panel.hidden = true;
      }
    },
    restore(state) {
      if (state.done) return;
      const total = task.mechanic === 'lock' ? 1 : task.slots.length;
      for (let index = 0; index < total; index++) {
        if (counts[index] >= 2 && !state.placed.includes(index)) {
          show(index);
          break;
        }
      }
    },
  };
}

function mount(container,task,{saved,onSave,onRead,retryCounts,onFailure}){
 const doc=container.ownerDocument;let state=initial(task,saved),selected=null,ghost=null;
 function e(tag,text,cls){const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
 function button(text,fn,cls){const b=e('button',text,cls);b.type='button';b.onclick=fn;return b;}
 container.classList.remove('panel');container.classList.add('game-player');container.replaceChildren();
 const intro=e('p',task.narrative,'world-story');container.append(intro);
 const world=e('section',undefined,'world-stage '+task.mechanic+'-world');world.setAttribute('aria-label',task.title+' game world');container.append(world);
 const scenery=e('div',undefined,'game-scenery');scenery.setAttribute('aria-hidden','true');scenery.innerHTML='<div class="voxel-cloud cloud-one"></div><div class="voxel-cloud cloud-two"></div><div class="voxel-hill"></div><div class="voxel-tree"></div><div class="town-house"></div><div class="town-gate"><span></span><span></span></div><div class="river-band"></div>';world.append(scenery);
 const sign=e('div',undefined,'world-sign');sign.append(e('span','EXPLORER’S WAYMARK','sign-label'),e('p',task.prompt));world.append(sign);
 const read=button('Read the waymark',()=>onRead(task.title,task.readText||task.narrative+' '+task.prompt+(task.equation?' '+task.equation:'')),'waymark-read');sign.append(read);
 const artwork = ['bridge', 'path'].includes(task.mechanic) ? QUEST_ART.bridge
   : task.mechanic === 'decoder' ? QUEST_ART.lookout : QUEST_ART.workshop;
 const hud = BQGameUI.createHud(world, artwork);
 const status=e('p',undefined,'world-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const destinations=e('div',undefined,'world-destinations');world.append(destinations);
 const supply=e('div',undefined,'supply-cart');const supplyTitle=e('strong',task.mechanic==='decoder'?'CRYPTOGRAPHIC KEY CASE':task.mechanic==='craft'?'INGREDIENT CART':task.mechanic==='path'?'CAUSE-STONE SUPPLY':'BUILDING BLOCK CART');supply.append(supplyTitle);const inventory=e('div',undefined,'world-inventory');supply.append(inventory);if(task.mechanic!=='lock')world.append(supply);
 const controls=e('div',undefined,'world-controls');const hint=button('Read the route hint',()=>{status.textContent=task.hint;},'route-hint');controls.append(hint);const scanner = createScanner(world, task, {retryCounts, onFailure, onRead});
 world.append(status, scanner.panel, controls);
 const instructions=e('p',task.mechanic==='lock'?'Turn the dials using their buttons, then pull the lever. Tab and Enter work too.':'Drag a piece from the cart to its inscription. Or select a piece, then tap its destination. Keyboard: Tab to a piece, Enter to pick it up, Tab to a destination and Enter to place it.','world-access');container.append(instructions);
 function setback(node){hud.play('spark');world.classList.remove('world-wobble');void world.offsetWidth;world.classList.add('world-wobble');if(node){node.classList.remove('piece-bounce');void node.offsetWidth;node.classList.add('piece-bounce');}status.textContent=task.mechanic==='lock'?'The power gears turn back. Try another combination, or read the route hint.':'The piece bounces back to the cart. That inscription needs another piece. Nothing is lost; try again or read the route hint.';}
 function commit(next,complete){try{onSave(next,complete);state=next;return true;}catch(error){status.textContent=error.message;return false;}}
 function attempt(index, id) {
   if (state.placed.includes(index)) {
     status.textContent = 'This spot is already complete.';
     return;
   }
   if (!id) {
     status.textContent = 'Pick up a piece from the cart first.';
     return;
   }
   const result = place(task, state, index, id);
   if (!result.correct) {
     setback(inventory.querySelector('[data-item="' + id + '"]'));
     status.textContent += scanner.failed(index);
     return;
   }
   if (!commit(result.state, result.complete)) return;
   selected = null;
   scanner.solved(index);
   render();
   hud.play(result.complete ? 'complete' : 'snap');
   status.textContent = result.complete ? task.success : 'Piece placed. Keep building.';
 }

 function restoreFocus(index, preventScroll = false) {
   destinations.querySelector('[data-slot="' + index + '"]')?.focus({preventScroll});
 }

 function choose(id) {
   selected = id;
   for (const button of inventory.querySelectorAll('button')) {
     button.setAttribute('aria-pressed', String(button.dataset.item === id));
   }
   hud.play('pickup');
   status.textContent = 'Piece picked up. Choose its destination inscription.';
 }

 const drag = BQGameUI.createDrag(world, '[data-slot]', {
   onSelect: choose,
   onGesture: hud.unlock,
   onLift(pointer) {
     choose(pointer.id);
     ghost = e('div', pointer.button.textContent, 'drag-piece-ghost');
     ghost.setAttribute('aria-hidden', 'true');
     ghost.style.left = pointer.x + 'px';
     ghost.style.top = pointer.y + 'px';
     doc.body.append(ghost);
   },
   onMove(pointer) {
     ghost.style.left = pointer.x + 'px';
     ghost.style.top = pointer.y + 'px';
   },
   onEnd() {
     ghost?.remove();
     ghost = null;
   },
   onDrop(destination, id) {
     const index = Number(destination.dataset.slot);
     attempt(index, id);
     restoreFocus(index, true);
   },
   onMiss() {
     status.textContent = 'Piece returned to the cart. Drag it to a spot or tap its destination.';
   },
 });

 function itemNode(item) {
   const piece = button(item.label, null, 'world-piece');
   piece.dataset.item = item.id;
   piece.setAttribute('aria-pressed', String(selected === item.id));
   const cube = e('span', undefined, 'piece-cube');
   cube.setAttribute('aria-hidden', 'true');
   piece.prepend(cube);
   drag.bind(piece, item.id);
   return piece;
 }
 function render(){drag.stop();world.classList.toggle('world-resolved',state.done);world.dataset.solved=String(state.done);const count=task.mechanic==='lock'?(state.done?1:0):state.placed.length,total=task.slots?.length||1;world.style.setProperty('--build-progress',String(count/total));hud.update(count,total);
 destinations.replaceChildren();inventory.replaceChildren();
 if(task.mechanic==='lock')renderLock();else{task.slots.forEach((inscription,i)=>{const done=state.placed.includes(i);const b=button('',()=>{attempt(i,selected);restoreFocus(i);},'game-destination '+(done?'filled':''));b.dataset.slot=String(i);b.setAttribute('aria-label',`${task.mechanic==='decoder'?'Console port':task.mechanic==='craft'?'Forge socket':task.mechanic==='path'?'Stepping stone':'Bridge foundation'} ${i+1}: ${inscription}${done?', placed':''}`);const label=e('span',inscription,'carved-inscription');b.append(label);if(done){const item=task.items.find(v=>v.id===task.solution[i]);b.append(e('strong',item.label,'placed-piece'));}else b.append(e('span',task.mechanic==='decoder'?'Insert cryptographic key':task.mechanic==='craft'?'Place ingredient here':task.mechanic==='path'?'Place cause-stone here':'Place block here','destination-action'));destinations.append(b);});
 const used=new Set(state.placed.map(i=>task.solution[i]));for(const item of task.items)if(!used.has(item.id))inventory.append(itemNode(item));if(!inventory.children.length)inventory.append(e('p','All pieces are in the world.','cart-empty'));
 if(task.mechanic==='craft'){const forge=e('div',undefined,'forge-center');forge.setAttribute('aria-hidden','true');forge.innerHTML='<span class="forge-flame"></span><span class="forged-key">⚿</span>';destinations.before(forge);world.querySelectorAll('.forge-center').forEach((v,i,a)=>{if(i<a.length-1)v.remove();});}}
 controls.replaceChildren(hint);if(state.done){controls.append(button('Practise this build again',()=>{if(commit(initial(task),false)){selected=null;render();status.textContent='A fresh practice build. Your recorded quest completion stays saved.';}},'route-hint'));status.textContent=task.success;}
 }
 function renderLock(){const console=e('div',undefined,'power-console');console.append(e('strong',task.equation+' = ?','equation-engraving'));const dials=e('div',undefined,'lock-dials');state.digits.forEach((digit,i)=>{const column=e('div',undefined,'dial-column');const turn=delta=>{if(state.done)return;const next={...state,digits:state.digits.slice()};next.digits[i]=(next.digits[i]+delta+10)%10;if(commit(next,false)){render();destinations.querySelector(`[data-dial="${i}"][data-turn="${delta}"]`)?.focus();}};const up=button('↻',()=>turn(1),'dial-turn');up.dataset.dial=i;up.dataset.turn=1;up.setAttribute('aria-label',`Increase dial ${i+1}`);const number=e('output',String(digit),'dial-number');number.setAttribute('aria-label',`Dial ${i+1}: ${digit}`);const down=button('↺',()=>turn(-1),'dial-turn');down.dataset.dial=i;down.dataset.turn=-1;down.setAttribute('aria-label',`Decrease dial ${i+1}`);up.disabled=down.disabled=state.done;column.append(up,number,down);dials.append(column);});console.append(dials,button('Pull the power lever',()=>{const r=unlock(task,state);if(!r.correct){setback(console);status.textContent+=scanner.failed(0);return;}if(commit(r.state,true)){scanner.solved(0);render();hud.play('complete');status.textContent=task.success;}},'power-lever'));destinations.append(console);}
 render();scanner.restore(state);return {stop(){drag.stop();hud.stop();}};
}
const api={initial,place,unlock,mount,createScanner,scaffoldClue};root.BQGame=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
