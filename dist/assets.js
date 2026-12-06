const SCENERY='landscape-v2.png';
const QUEST_ART={bridge:'quest-snow-crossing.jpg',workshop:'quest-lantern-workshop.jpg',lookout:'quest-cherry-lookout.jpg'};
function questArtwork(quest){
  if(quest?.id==='original-adventure')return QUEST_ART.bridge;
  const task=quest?.tasks?.find(t=>t.type==='game');
  const template=task?.gameConfig?.template;
  if(template==='bridge_builder'||task?.mechanic==='bridge'||task?.mechanic==='path')return QUEST_ART.bridge;
  if(template==='circuit_breaker'||task?.mechanic==='craft'||task?.mechanic==='lock')return QUEST_ART.workshop;
  if(template==='signal_decoder'||quest?.tasks?.some(t=>t.type==='reflection'))return QUEST_ART.lookout;
  return QUEST_ART.workshop;
}
