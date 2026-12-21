import {readFile} from 'node:fs/promises';
import GameConfig from '../dist/game-config.js';
import QuestModel from '../dist/quest-model.js';
import {createQuestEndpoint} from '../backend/quest-endpoint.mjs';
import {teacherAuthorized} from '../backend/server-security.mjs';

const systemPrompt = await readFile(new URL('../backend/game-parser.system.md', import.meta.url), 'utf8');
const schema = JSON.parse(await readFile(new URL('../backend/game-config.schema.json', import.meta.url), 'utf8'));
const generate = createQuestEndpoint({
  systemPrompt, schema, validateConfig: GameConfig.validate, validCategory: QuestModel.validCategory, languages: QuestModel.LANGUAGES,
  authorize: teacherAuthorized,
});

export default {fetch: request => generate(request, process.env)};
