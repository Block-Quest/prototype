const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const G = require('../dist/quest-generator.js');
const C = require('../dist/game-config.js');
const M = require('../dist/quest-model.js');
const P = require('../dist/content-parser.js');
const U = require('../dist/curriculum-upload.js');
const {QuestStore} = require('../dist/quest-store.js');

const schema = require('../backend/game-config.schema.json');
const systemPrompt = fs.readFileSync(require.resolve('../backend/game-parser.system.md'), 'utf8');
const env = {BLOCKQUEST_LLM_URL: 'https://provider.example/v1/chat/completions', BLOCKQUEST_LLM_MODEL: 'test-model'};
const input = {subject: 'Media Literacy', topic: 'How messages spread', text: 'Heat causes ice to melt.'};
const config = () => G.generate(input).tasks[0].gameConfig;
const completion = result => Response.json({
  choices: [{finish_reason: 'stop', message: {content: JSON.stringify(result)}}],
});
const request = (body = input, headers = {}) => new Request('https://blockquest.example/api/quests/generate', {
  method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body),
});
async function endpoint(fetchUpstream) {
  const {createQuestEndpoint} = await import('../backend/quest-endpoint.mjs');
  return createQuestEndpoint({systemPrompt, schema, validateConfig: C.validate, validCategory: M.validCategory, languages: M.LANGUAGES, fetchUpstream});
}

test('uploaded text travels to the configured endpoint with the exact prompt and schema, then becomes an editable assignment', async () => {
  const generate = await endpoint(async (url, options) => {
    assert.equal(url, env.BLOCKQUEST_LLM_URL);
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, env.BLOCKQUEST_LLM_MODEL);
    assert.equal(payload.messages[0].content, systemPrompt);
    assert.equal(JSON.parse(payload.messages[1].content).sourceMaterial, input.text);
    assert.deepEqual(payload.response_format.json_schema.schema, schema);
    assert.equal(payload.response_format.json_schema.strict, true);
    return completion({gameConfig: config()});
  });
  const originalFetch = global.fetch;
  global.fetch = (path, options) => {
    assert.equal(path, '/api/quests/generate');
    assert.equal(JSON.parse(options.body).title, undefined);
    return generate(new Request('https://blockquest.example' + path, options), env);
  };
  try {
    let source;
    const importer = U.createImporter({applyText: text => { source = text; }, onPending() {}, onStatus() {}});
    assert.equal(await importer.load(new File([input.text], 'lesson.md')), input.text);
    const generated = await G.generateDraft({...input, text: source, title: 'Science relay'});
    assert.equal(generated.generator, 'llm');
    const before = generated.tasks[0].gameConfig;
    const edited = G.editMission(generated, generated.tasks[0].id, {
      ...before.mission,
      title: 'Ice station',
      briefing: 'Recover the polar relay.',
      objective: 'Connect the matching terminals.',
      success: 'The ice station is open.',
      nextSector: 'Frost deck',
    }, 'Look for the effect of heat.');
    assert.deepEqual(edited.tasks[0].gameConfig.puzzle, before.puzzle);
    assert.equal(edited.title, 'Science relay');
    assert.equal(edited.intro, 'Recover the polar relay.');
    assert.equal(edited.guide.example, 'Connect the matching terminals.');
    const storage = new Map();
    const browserStorage = {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)};
    const store = new QuestStore(browserStorage);
    store.saveDraft(generated);
    store.saveDraft(edited);
    store.publish(edited.id);
    const restored = new QuestStore(browserStorage);
    restored.launch(edited.id);
    assert.equal(restored.data.quests[0].tasks[0].gameConfig.mission.nextSector, 'Frost deck');
    assert.equal(restored.data.quests[0].tasks[0].hint, 'Look for the effect of heat.');
    assert.equal(restored.data.quests[0].generator, 'llm');
    assert.equal(restored.data.quests[0].status, 'published');
  } finally {
    global.fetch = originalFetch;
  }
});

test('rejects invalid provider output and refuses cross-origin requests before sending text', async () => {
  const invalidCases = [
    c => { c.extra = true; },
    c => { delete c.mission.success; },
    c => { c.ageRange.push(17); },
    c => { c.puzzle.pieces[0].label = 12; },
    c => { c.evidence[0].quote = 'Invented material'; },
    c => { c.puzzle.solution[0].targetId = 'absent-target'; },
  ];
  for (const modify of invalidCases) {
    const bad = config();
    modify(bad);
    let calls = 0;
    const generate = await endpoint(async () => {
      calls++;
      return completion({gameConfig: bad});
    });
    assert.equal((await generate(request(input, {origin: 'https://other.example'}), env)).status, 403);
    assert.equal(calls, 0);
    const response = await generate(request(), env);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).gameConfig, undefined);
  }
  const generate = await endpoint(() => { throw new Error('No network'); });
  const response = await generate(request(), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'llm_unavailable');
});

test('offline fallback handles service unavailability and surfaces invalid model responses', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => Response.json({code: 'llm_unavailable'}, {status: 503});
    assert.equal((await P.generate(input)).generator, 'offline');
    global.fetch = async () => Response.json({error: 'The AI returned an invalid quest.'}, {status: 502});
    await assert.rejects(P.generate(input), /invalid quest/);
    const controller = new AbortController();
    controller.abort();
    global.fetch = async () => { throw new Error('Connection interrupted'); };
    await assert.rejects(P.generate(input, {signal: controller.signal}));
  } finally {
    global.fetch = originalFetch;
  }
});
