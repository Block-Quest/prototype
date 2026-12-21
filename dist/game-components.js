(function(root){
'use strict';
const uiText = (node, key, args) => {
  if (root.BQI18n) return root.BQI18n.set(node, key, args);
  node.textContent = key;
  return node;
};
const authoredText = (node, text) => {
  if (root.BQI18n) root.BQI18n.raw(node, text);
  else node.textContent = text;
};

function taskFromConfig(c){const solution=c.puzzle.targets.map(t=>c.puzzle.solution.find(s=>s.targetId===t.id).pieceId);return {title:c.mission.title,narrative:c.mission.briefing,prompt:c.mission.objective,readText:[c.mission.briefing,c.mission.objective,...c.puzzle.targets.map(t=>t.inscription),c.puzzle.pieces.map(p=>p.label).join('; ')].join('. '),hint:c.hint,conceptType:c.conceptType,success:`${c.mission.success} Next sector: ${c.mission.nextSector}.`,mechanic:c.template==='bridge_builder'?'bridge':c.template==='circuit_breaker'?'circuit':'decoder',items:c.puzzle.pieces,slots:c.puzzle.targets.map(t=>t.inscription),solution};}
class BridgeBuilder{
 mount(container,c,options){const handle=BQGame.mount(container,taskFromConfig(c),options);container.querySelector('.world-stage').classList.add('outpost-scene','bridge-builder-scene');return handle;}
}
class SignalDecoder{
 mount(container,c,options){const handle=BQGame.mount(container,taskFromConfig(c),options);const stage=container.querySelector('.world-stage');stage.classList.add('outpost-scene','signal-decoder-scene');const face=container.ownerDocument.createElement('div');face.className='signal-array';face.setAttribute('aria-hidden','true');face.innerHTML='<span></span><span></span><span></span><span></span><span></span><span></span><span></span>';stage.querySelector('.world-destinations').before(face);return handle;}
}
class CircuitBreaker{
 mount(container,c,{saved,onSave,onRead,retryCounts,onFailure}){
 const doc=container.ownerDocument,t=taskFromConfig(c);let state=BQGame.initial(t,saved),selected=null,wirePointer=null,stopped=false;
 const e=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};const button=(text,fn,cls)=>{const b=e('button',text,cls);b.type='button';b.onclick=fn;return b;};
 const uiButton = (key, action, cls) => uiText(button(key, action, cls), key);
 container.classList.remove('panel');container.classList.add('game-player');container.replaceChildren();container.append(e('p',c.mission.briefing,'world-story'));
 const stage=e('section',undefined,'world-stage outpost-scene circuit-breaker-scene');stage.setAttribute('aria-label',c.mission.title+' circuit board');container.append(stage);
 const sign=e('div',undefined,'world-sign');sign.append(uiText(e('span', undefined,'sign-label'), 'RELAY STATION / MAINTENANCE PANEL'),e('p',c.mission.objective),uiButton('Read the terminal',()=>onRead(c.mission.title,t.readText),'waymark-read'));stage.append(sign);
 const hud = BQGameUI.createHud(stage, QUEST_ART.workshop);
 const door=e('div',undefined,'blast-door');door.setAttribute('aria-hidden','true');door.innerHTML='<span></span><span></span>';stage.append(door);
 const board=e('div',undefined,'circuit-board');const left=e('div',undefined,'source-terminals'),right=e('div',undefined,'target-terminals');const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('power-wires');svg.setAttribute('aria-hidden','true');const spark=e('div',undefined,'circuit-spark');spark.setAttribute('aria-hidden','true');board.append(svg,left,right,spark);stage.append(board);
 const status=e('p',undefined,'world-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const scanner=BQGame.createScanner(stage,t,{retryCounts,onFailure,onRead});stage.append(status,scanner.panel);const controls=e('div',undefined,'world-controls');controls.append(uiButton('Open maintenance hint',()=>{authoredText(status,c.hint);},'route-hint'));stage.append(controls);container.append(uiText(e('p', undefined,'world-access'), 'Drag a cable from a source terminal to a destination. Or use Tab and Enter to select a source, then a destination. All connections have the same keyboard and tap alternative.'));
 function commit(next,complete){try{onSave(next,complete);state=next;return true;}catch(error){uiText(status,error.message);return false;}}
 function connect(index, id) {
   if (state.placed.includes(index)) {
     uiText(status, 'This terminal is already powered.');
     return;
   }
   if (!id) {
     uiText(status, 'Select a source terminal before connecting its cable.');
     return;
   }
   const result = BQGame.place(t, state, index, id);
   if (!result.correct) {
     hud.play('spark');
     stage.classList.remove('crossed-wire');
     void stage.offsetWidth;
     stage.classList.add('crossed-wire');
     authoredText(status, '');
     status.replaceChildren(uiText(e('span'), 'The cable sparked and retracted. Try a different terminal or open the maintenance hint.'));
     const clue = scanner.failed(index);
     if (clue) status.append(' ', uiText(e('span'), clue.trim()));
     return;
   }
   if (!commit(result.state, result.complete)) return;
   selected = null;
   scanner.solved(index);
   render();
   hud.play(result.complete ? 'complete' : 'snap');
   if (result.complete) authoredText(status, t.success);
   else uiText(status, 'Circuit latched. Keep connecting the terminals.');
 }

 function choose(id) {
   selected = id;
   for (const button of left.querySelectorAll('button')) {
     button.setAttribute('aria-pressed', String(button.dataset.piece === id));
   }
   hud.play('pickup');
   uiText(status, 'Cable selected. Connect it to a destination terminal.');
 }

 function focusTerminal(index, preventScroll = false) {
   right.querySelector(`[data-target="${index}"]`)?.focus({preventScroll});
 }

 const drag = BQGameUI.createDrag(board, '[data-target]', {
   onSelect: choose,
   onGesture: hud.unlock,
   onLift: pointer => choose(pointer.id),
   onMove(pointer) {
     wirePointer = pointer;
     draw();
   },
   onEnd() {
     wirePointer = null;
     draw();
   },
   onDrop(destination, id) {
     const index = Number(destination.dataset.target);
     connect(index, id);
     focusTerminal(index, true);
   },
   onMiss() {
     uiText(status, 'Cable retracted. Drag it to a terminal or tap its destination.');
   },
 });

 function render() {
   drag.stop();
   stage.classList.toggle('world-resolved', state.done);
   stage.dataset.solved = String(state.done);
   hud.update(state.placed.length, c.puzzle.targets.length);
   left.replaceChildren();
   right.replaceChildren();
   const used = new Set(state.placed.map(index => t.solution[index]));
   for (const piece of c.puzzle.pieces) {
     const source = button(piece.label, null, 'terminal source-terminal');
     source.dataset.piece = piece.id;
     if (root.BQI18n) root.BQI18n.label(source, 'Source terminal: {piece}', {piece: piece.label});
     else source.setAttribute('aria-label', `Source terminal: ${piece.label}`);
     source.setAttribute('aria-pressed', String(selected === piece.id));
     source.disabled = used.has(piece.id);
     drag.bind(source, piece.id);
     left.append(source);
   }

   c.puzzle.targets.forEach((target, index) => {
     const destination = button(target.inscription, () => {
       connect(index, selected);
       focusTerminal(index);
     }, 'terminal target-terminal');
     const powered = state.placed.includes(index);
     destination.dataset.target = String(index);
     destination.classList.toggle('powered', powered);
     if (root.BQI18n) root.BQI18n.label(destination, 'Destination terminal {number}: {target}', {
       number: index + 1,
       target: () => target.inscription + (powered ? root.BQI18n.t(', powered') : ''),
     });
     else destination.setAttribute('aria-label', `Destination terminal ${index + 1}: ${target.inscription}${powered ? ', powered' : ''}`);
     right.append(destination);
   });
   draw();
   if (state.done) authoredText(status, t.success);
 }
 function draw(){if(stopped)return;svg.replaceChildren();const rect=board.getBoundingClientRect();svg.setAttribute('viewBox',`0 0 ${Math.max(1,rect.width)} ${Math.max(1,rect.height)}`);function wire(id,index,end){const from=left.querySelector(`[data-piece="${id}"]`);if(!from)return;const a=from.getBoundingClientRect();let x2,y2;if(end){x2=end.x-rect.left;y2=end.y-rect.top;}else{const to=right.querySelector(`[data-target="${index}"]`);if(!to)return;const b=to.getBoundingClientRect();x2=b.left-rect.left;y2=b.top+b.height/2-rect.top;}const x1=a.right-rect.left,y1=a.top+a.height/2-rect.top,mid=(x1+x2)/2;const path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',`M${x1} ${y1} C${mid} ${y1},${mid} ${y2},${x2} ${y2}`);path.classList.add(end?'wire-preview':'wire-live');svg.append(path);}
 for(const index of state.placed)wire(t.solution[index],index);if(wirePointer)wire(wirePointer.id,0,wirePointer);
 }
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;observer?.observe(board);render();scanner.restore(state);return {stop(){stopped=true;observer?.disconnect();drag.stop();hud.stop();}};
 }
}
const components={bridge_builder:new BridgeBuilder(),circuit_breaker:new CircuitBreaker(),signal_decoder:new SignalDecoder()};
function mount(container,config,options){const validated=BQConfig.validate(config);return components[validated.template].mount(container,validated,options);}
const api={BridgeBuilder,CircuitBreaker,SignalDecoder,mount,taskFromConfig};root.BQComponents=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
