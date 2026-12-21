const assert = require('node:assert/strict');
const {test} = require('node:test');
const {randomUUID, createHash} = require('node:crypto');
const Generator = require('../dist/quest-generator.js');
const {ClassroomStore} = require('../dist/quest-store.js');

const staff = 'staff-only-access-example-for-tests';
const env = {
  BLOCKQUEST_TEACHER_ACCESS_CODE: staff, SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'sb_publishable_test', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
};
const input = {subject: 'English', topic: 'Grammar', text: 'Heat causes ice to melt. Rain causes rivers to rise.'};

function mockSupabase() {
  const quests = new Map(), sessions = new Map();
  return {quests, sessions, async fetch(url, options) {
    const path = url.pathname.replace('/rest/v1/', '');
    const filter = url.searchParams;
    const eq = name => filter.get(name)?.slice(3);
    const body = options.body ? JSON.parse(options.body) : null;
    const rows = values => Response.json(values);
    const conflict = () => Response.json({code: '23505'}, {status: 409});
    assert.equal(options.headers.apikey, path === 'rpc/bq_find_quest' ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(options.headers.authorization, undefined);
    switch (path) {
      case 'quests':
        if (body) {
          if (quests.has(body.join_code) || [...quests.values()].some(q => body.publish_id === q.publish_id)) return conflict();
          assert.deepEqual(Object.keys(body).sort(), ['game_config', 'join_code', 'publish_id', 'subject', 'title', 'topic']);
          quests.set(body.join_code, body);
          return rows([body]);
        }
        return rows([...quests.values()].filter(q =>
          (!eq('join_code') || q.join_code === eq('join_code')) && (!eq('publish_id') || q.publish_id === eq('publish_id'))));
      case 'rpc/bq_find_quest': {
        const quest = quests.get(body.code);
        return rows(quest ? [quest] : []);
      }
      case 'rpc/bq_create_session': {
        const key = body.code + ':' + body.alias;
        if (sessions.has(key)) return rows(false);
        sessions.set(key, {join_code: body.code, token_hash: body.digest, callsign: body.alias,
          current_stage: 0, retries_by_step: [0, 0], completed: false});
        return rows(true);
      }
      case 'rpc/bq_upsert_progress': {
        const session = [...sessions.values()].find(s => s.join_code === body.code && s.token_hash === body.digest);
        if (!session) return rows(false);
        session.current_stage = Math.max(session.current_stage, body.stage);
        session.retries_by_step = session.retries_by_step.map((value, i) => Math.max(value, body.retries[i]));
        session.completed ||= body.done;
        return rows(true);
      }
      case 'quest_sessions':
        return rows([...sessions.values()].filter(s => s.join_code === eq('join_code') &&
          (!eq('token_hash') || s.token_hash === eq('token_hash'))).map(({callsign, current_stage, retries_by_step, completed}) =>
          ({callsign, current_stage, retries_by_step, completed})));
      default: throw Error('Unexpected mocked route: ' + path);
    }
  }};
}

test('live publish, anonymous joins, protected progress and teacher poll use Supabase without source text', async () => {
  const {createClassroomEndpoint} = await import('../backend/classroom-endpoint.mjs');
  const {classroomDatabase} = await import('../backend/supabase-classroom.mjs');
  const db = mockSupabase();
  const endpoint = createClassroomEndpoint({connect: config => classroomDatabase(config, db.fetch)});
  const fetchRequest = (url, options) => endpoint(new Request('https://classroom.example' + url, options), env);
  const request = async (action, data, token) => {
    const response = await fetchRequest('/api/classroom', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})},
      body: JSON.stringify({action, ...data}),
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return [response.status, await response.json()];
  };
  const draft = Generator.generate({...input, subject: 'Media Literacy', topic: 'How messages spread', language: 'sv-SE'}, 'quest-' + randomUUID());
  const teacher = new ClassroomStore({fetchRequest});
  teacher.accessCode = staff;
  const {joinCode} = await teacher.publish(draft);
  assert.match(joinCode, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal((await teacher.publish(draft)).joinCode, joinCode);
  assert.equal(db.quests.size, 1);
  assert.equal(db.quests.get(joinCode).game_config.evidence, undefined);
  assert.equal(db.quests.get(joinCode).game_config.selectionReason, undefined);
  assert.ok(!JSON.stringify(db.quests.get(joinCode)).includes(input.text));
  assert.equal((await request('dashboard', {joinCode}))[0], 401);
  assert.equal((await request('publish', {title: 'Unauthorized'}))[0], 401);
  assert.equal((await request('join', {joinCode: 'ZZ9999'}))[0], 404);
  assert.equal((await request('join', {joinCode: 'A0O999'}))[0], 422);

  let saved;
  const tab = {getItem: () => saved, setItem: (_, value) => { saved = value; }};
  const syncs = [];
  const student = new ClassroomStore({fetchRequest, sessionStorage: tab, onSync: value => syncs.push(value)});
  const joined = await student.join(joinCode);
  assert.match(joined.callsign, /^[A-Z][a-z]+ [A-Z][a-z]+ [1-9]\d{0,2}$/);
  const playable = Generator.fromClassroom(joined.quest);
  assert.equal(playable.tasks[0].gameConfig.template, 'circuit_breaker');
  assert.equal(playable.language, 'sv-SE');
  assert.equal(playable.subject, 'Media Literacy');
  assert.equal(playable.topic, 'How messages spread');
  const {language, ...oldConfig} = joined.quest.game_config;
  assert.equal(Generator.fromClassroom({...joined.quest, game_config: oldConfig}).language, 'en-GB');
  assert.equal(db.sessions.size, 1);
  assert.ok(!JSON.stringify([...db.sessions.values()]).includes(joined.token));
  const other = (await request('join', {joinCode, callsign: 'Do not persist me'}))[1];
  assert.notEqual(other.callsign, joined.callsign);
  assert.equal((await request('dashboard', {joinCode}, other.token))[0], 401);
  const progress = {joinCode, currentStage: 1, retriesByStep: [2, 0], completed: false};
  assert.equal((await request('progress', progress, 'x'.repeat(43)))[0], 404);
  assert.equal((await request('progress', {...progress, retriesByStep: ['name']}, joined.token))[0], 422);
  assert.equal((await request('progress', {...progress, joinCode: 'ZZ9999'}, joined.token))[0], 404);

  student.update({currentStage: 2, retriesByStep: [3, 0], completed: true, placed: [0, 1]});
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(syncs.includes('Progress synced.'));
  assert.equal((await request('progress', progress, joined.token))[0], 200);
  const result = await teacher.dashboard(joinCode);
  assert.equal(result.concept, 'cause_effect');
  assert.deepEqual(result.sessions.find(s => s.callsign === joined.callsign), {
    callsign: joined.callsign, current_stage: 2, retries_by_step: [3, 0], completed: true,
  });
  assert.equal(result.sessions.find(s => s.callsign === other.callsign).completed, false);
  assert.ok(!JSON.stringify(result).includes(createHash('sha256').update(joined.token).digest('hex')));
  const restored = await new ClassroomStore({fetchRequest, sessionStorage: tab}).join(joinCode);
  assert.equal(restored.callsign, joined.callsign);
  assert.deepEqual(restored.progress.placed, [0, 1]);
  assert.equal(db.sessions.size, 2);
});

test('Vercel generation rejects unauthenticated input before reaching the model, with storage disabled upstream', async () => {
  const route = (await import('../api/generate-quest.mjs')).default;
  const request = new Request('https://classroom.example/api/generate-quest', {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(input),
  });
  assert.equal((await route.fetch(request)).status, 401);
  const {buildParserRequest} = await import('../backend/quest-endpoint.mjs');
  assert.equal(buildParserRequest(input, 'prompt', {}, 'model').store, false);
});
