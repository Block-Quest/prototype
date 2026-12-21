import {randomBytes, randomInt} from 'node:crypto';
import Config from '../dist/game-config.js';
import Model from '../dist/quest-model.js';
import {json, readJson} from './quest-endpoint.mjs';
import {hash, teacherAuthorized} from './server-security.mjs';
import {classroomDatabase} from './supabase-classroom.mjs';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TEACHER_ACTIONS = new Set(['unlock', 'publish', 'list', 'dashboard']);
const STUDENT_ACTIONS = new Set(['join', 'resume', 'progress']);
const PROGRESS_COLUMNS = 'callsign,current_stage,retries_by_step,completed';
const QUEST_COLUMNS = 'join_code,title,subject,topic,game_config';
const ADJECTIVES = ['Arctic', 'Silver', 'Copper', 'Solar', 'Alpine', 'Crimson'];
const ANIMALS = ['Fox', 'Raven', 'Lynx', 'Wolf', 'Owl', 'Falcon'];
const choose = values => values[randomInt(values.length)];
const active = () => 'gt.' + new Date().toISOString();
const missingQuest = () => json(404, {error: 'That join code is invalid or the quest has expired.'});
const missingSession = () => json(404, {error: 'This session has ended. Join the quest again if it is still open.'});

function publishFields(input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 100 || !UUID_PATTERN.test(input.publishId || '') ||
      typeof input.subject !== 'string' || !Object.hasOwn(Model.SUBJECTS, input.subject) ||
      !Model.SUBJECTS[input.subject].includes(input.topic)) throw Error('Invalid quest details.');
  // The parser evidence and reasoning are only needed while a teacher reviews the draft.
  const config = Config.validate({...input.gameConfig, selectionReason: 'Reviewed for classroom use.',
    evidence: [{quote: 'Classroom mission', concept: 'Mission'}]});
  delete config.evidence;
  delete config.selectionReason;
  return {publish_id: input.publishId, title, subject: input.subject, topic: input.topic, game_config: {...config, language: Model.questLanguage(input.language)}};
}

async function publish(db, fields) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const join_code = Array.from({length: 6}, () => choose(CODE_ALPHABET)).join('');
    try {
      const [row] = await db('quests', {body: {...fields, join_code}, prefer: 'return=representation'});
      return json(201, {joinCode: row.join_code});
    } catch (error) {
      if (error.code !== '23505') throw error;
      const [existing] = await db('quests', {query: {
        select: 'join_code', publish_id: 'eq.' + fields.publish_id, expires_at: active(),
      }});
      if (existing) return json(200, {joinCode: existing.join_code});
    }
  }
  return json(409, {error: 'Could not reserve a classroom code. Generate a fresh draft and try again.'});
}

export function createClassroomEndpoint({connect = classroomDatabase} = {}) {
  return async function classroom(request, env) {
    if (request.method !== 'POST') return json(405, {error: 'Use POST for classroom requests.'}, {allow: 'POST'});
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      return json(403, {error: 'Open the classroom from the BlockQuest page.'});
    }
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return json(415, {error: 'Send a JSON request.'});
    }

    let input;
    try {
      input = await readJson(request, 64 * 1024);
    } catch {
      return json(400, {error: 'Send a valid classroom request.'});
    }
    const action = input?.action;
    const teacher = TEACHER_ACTIONS.has(action);
    if (!teacher && !STUDENT_ACTIONS.has(action)) return json(400, {error: 'Unknown classroom request.'});
    if (teacher && !teacherAuthorized(request, env)) return json(401, {error: 'Enter the staff access code.'});

    let db;
    try { db = connect(env); }
    catch { return json(503, {error: 'Classroom storage is unavailable. Check the deployment configuration.'}); }
    try {
      if (action === 'unlock' || action === 'list') {
        const quests = await db('quests', {query: {
          select: 'join_code,title,subject,topic', expires_at: active(), order: 'expires_at.desc', limit: 50,
        }});
        return json(200, {quests});
      }
      if (action === 'publish') {
        let fields;
        try { fields = publishFields(input); }
        catch { return json(422, {error: 'Review the quest details and game configuration before publishing.'}); }
        return await publish(db, fields);
      }
      if (typeof input.joinCode !== 'string' || !CODE_PATTERN.test(input.joinCode)) {
        return json(422, {error: 'Enter the six-character classroom join code.'});
      }
      const code = input.joinCode;
      if (action === 'dashboard') {
        const [quest] = await db('quests', {query: {select: QUEST_COLUMNS, join_code: 'eq.' + code, expires_at: active()}});
        if (!quest) return missingQuest();
        const sessions = await db('quest_sessions', {query: {
          select: PROGRESS_COLUMNS, join_code: 'eq.' + code, order: 'callsign', limit: 150,
        }});
        return json(200, {concept: quest.game_config.conceptType, sessions});
      }
      if (action === 'join') {
        const [quest] = await db('rpc/bq_find_quest', {body: {code}, server: false});
        if (!quest) return missingQuest();
        const token = randomBytes(32).toString('base64url');
        for (let attempt = 0; attempt < 8; attempt++) {
          const callsign = choose(ADJECTIVES) + ' ' + choose(ANIMALS) + ' ' + randomInt(1, 1000);
          const created = await db('rpc/bq_create_session', {body: {code, alias: callsign, digest: hash(token)}});
          if (created) return json(201, {quest, token, callsign});
        }
        return json(503, {error: 'Could not reserve an explorer callsign. Try joining again.'});
      }

      const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
      if (!token) return json(401, {error: 'Join the quest on this device before sending progress.'});
      const digest = hash(token);
      if (action === 'resume') {
        const [session] = await db('quest_sessions', {query: {
          select: PROGRESS_COLUMNS, join_code: 'eq.' + code, token_hash: 'eq.' + digest,
        }});
        if (!session) return missingSession();
        const [quest] = await db('rpc/bq_find_quest', {body: {code}, server: false});
        return quest ? json(200, {quest, ...session}) : missingSession();
      }
      const {currentStage: stage, retriesByStep: retries, completed: done} = input;
      if (!Number.isInteger(stage) || stage < 0 || stage > 2 || typeof done !== 'boolean' ||
          !Array.isArray(retries) || retries.length < 1 || retries.length > 4 ||
          retries.some(count => !Number.isInteger(count) || count < 0 || count > 999)) {
        return json(422, {error: 'The progress update is invalid.'});
      }
      const updated = await db('rpc/bq_upsert_progress', {body: {code, digest, stage, retries, done}});
      return updated ? json(200, {saved: true}) : missingSession();
    } catch (error) {
      if (error.code === 'P0002') return missingQuest();
      if (error.code === '54000') return json(409, {error: 'This quest is full. Ask your teacher for a fresh join code.'});
      return json(503, {error: 'Classroom storage could not be reached. Try again shortly.'});
    }
  };
}
