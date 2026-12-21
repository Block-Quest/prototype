import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import GameConfig from '../dist/game-config.js';
import QuestModel from '../dist/quest-model.js';
import {createQuestEndpoint} from './quest-endpoint.mjs';
import {createTtsEndpoint} from './tts-endpoint.mjs';
import {createClassroomEndpoint} from './classroom-endpoint.mjs';
import {createSiteHandler, localAdventureIndex} from './site-runtime.mjs';
import {teacherAuthorized} from './server-security.mjs';

const systemPrompt = await readFile(new URL('./game-parser.system.md', import.meta.url), 'utf8');
const schema = JSON.parse(await readFile(new URL('./game-config.schema.json', import.meta.url), 'utf8'));
const live = process.env.BLOCKQUEST_CLASSROOM === '1';
const generate = createQuestEndpoint({
  systemPrompt, schema, validateConfig: GameConfig.validate, validCategory: QuestModel.validCategory, languages: QuestModel.LANGUAGES,
  ...(live && {authorize: teacherAuthorized}),
});
const classroom = createClassroomEndpoint();
const tts = createTtsEndpoint();
const serveAsset = createSiteHandler(generate, async filename => {
  try {
    const base = live ? '../vercel-static/' : '../dist/';
    const file = new URL(base + filename, import.meta.url);
    return !live && filename === 'index.html'
      ? localAdventureIndex(await readFile(file, 'utf8')) : await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
});

const port = Number(process.env.PORT || 4186);
const server = createServer(async (req, res) => {
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  try {
    const request = new Request(new URL(req.url, 'http://' + req.headers.host), {
      method: req.method,
      headers: req.headers,
      signal: controller.signal,
      ...(!['GET', 'HEAD'].includes(req.method) && {body: Readable.toWeb(req), duplex: 'half'}),
    });
    const path = new URL(request.url).pathname;
    const response = live && path === '/api/classroom' ? await classroom(request, process.env) :
      live && path === '/api/tts' ? await tts(request, process.env) :
      live && path === '/api/generate-quest' ? await generate(request, process.env) :
      await serveAsset(request, process.env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end('BlockQuest could not process the request.');
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('BlockQuest preview at http://127.0.0.1:' + server.address().port);
});
