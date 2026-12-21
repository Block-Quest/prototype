(function(root){
  'use strict';
  const Model = root.BQModel || require('./quest-model.js');
  const Parser = root.BQParser || require('./content-parser.js');
  const Config = root.BQConfig || require('./game-config.js');

  function missionTask(task, gameConfig) {
    return {
      ...task,
      title: gameConfig.mission.title,
      prompt: gameConfig.mission.objective,
      hint: gameConfig.hint,
      explanation: gameConfig.selectionReason,
      gameConfig,
    };
  }

  function buildDraft(input, gameConfig, generator, id) {
    const mission = gameConfig.mission;
    return Model.validate({
      version: 3,
      language: input.language,
      id: id || 'quest-' + (root.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)),
      title: input.title?.trim() || mission.title,
      subject: input.subject,
      topic: input.topic,
      source: input.text,
      generator,
      status: 'draft',
      createdAt: new Date().toISOString(),
      intro: mission.briefing,
      guide: {
        title: 'Recovered field log',
        text: 'Read the field log and the mission objective before changing the scene.',
        example: mission.objective,
      },
      tasks: [missionTask({id: 'sector-mission', type: 'game'}, gameConfig)],
      selfCheck: [
        'I can explain the concept behind the connections I made.',
        'I can use the field log to check my reasoning.',
        'I can explain how my solution opened the next sector.',
      ],
    });
  }

  function generate(input, id) {
    return buildDraft(input, Parser.parseMaterial(input).gameConfig, 'offline', id);
  }

  async function generateDraft(input, options) {
    const result = await Parser.generate(input, options);
    return buildDraft(input, result.gameConfig, result.generator);
  }

  function editMission(quest, taskId, mission, hint) {
    const task = quest.tasks.find(item => item.id === taskId);
    if (quest.status !== 'draft' || !task?.gameConfig) throw Error('Choose an editable quest draft.');
    const gameConfig = Config.validate({...task.gameConfig, mission, hint}, quest.source);
    const edited = {...quest, tasks: quest.tasks.map(item => item === task ? missionTask(item, gameConfig) : item)};
    if (task === quest.tasks[0]) {
      edited.intro = gameConfig.mission.briefing;
      edited.guide = {...quest.guide, example: gameConfig.mission.objective};
      if (quest.title === task.gameConfig.mission.title) edited.title = gameConfig.mission.title;
    }
    return Model.validate(edited);
  }

  function fromClassroom(row) {
    const source = 'Classroom mission';
    const {language = row.language, ...gameConfig} = row.game_config;
    const config = Config.validate({...gameConfig, selectionReason: 'Reviewed for classroom use.',
      evidence: [{quote: source, concept: 'Mission'}]}, source);
    return {...buildDraft({...row, language, text: source}, config, 'original', 'classroom-' + row.join_code), status: 'published'};
  }

  const api = {generate, generateDraft, editMission, fromClassroom, analyze: Parser.parseMaterial};
  root.BQGenerator = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
