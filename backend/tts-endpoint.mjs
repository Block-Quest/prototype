import {json, readJson} from './quest-endpoint.mjs';
import {hash, teacherAuthorized} from './server-security.mjs';
import {classroomDatabase} from './supabase-classroom.mjs';

const speeds = [0.85, 0.95, 1.05];
const maxText = 4096;

async function classroomAuthorized(input, request, env) {
  if (teacherAuthorized(request, env)) return true;
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!token || typeof input.joinCode !== 'string' || !/^[A-HJ-NP-Z2-9]{6}$/.test(input.joinCode)) return false;
  const db = classroomDatabase(env);
  const [session] = await db('quest_sessions', {query: {
    select: 'join_code,quests!inner(expires_at)', join_code: 'eq.' + input.joinCode,
    token_hash: 'eq.' + hash(token), 'quests.expires_at': 'gt.' + new Date().toISOString(), limit: 1,
  }});
  return Boolean(session);
}

export function createTtsEndpoint({fetchUpstream = fetch, authorize = classroomAuthorized} = {}) {
  return async function speak(request, env) {
    if (request.method !== 'POST') return json(405, {error: 'Use POST for read-aloud.'}, {allow: 'POST'});
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      return json(403, {error: 'Start read-aloud from BlockQuest.'});
    }
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return json(415, {error: 'Send a JSON request.'});
    }
    let input;
    try {
      input = await readJson(request, 32 * 1024);
    } catch {
      return json(400, {error: 'Send valid task text.'});
    }
    if (typeof input?.text !== 'string' || !input.text.trim() || input.text.length > maxText ||
        !speeds.includes(input.speed)) return json(422, {error: 'Invalid text or reading speed.'});
    if (!env.BLOCKQUEST_LLM_API_KEY) return json(503, {error: 'Natural audio is unavailable.'});
    try {
      if (!await authorize(input, request, env)) return json(401, {error: 'Join a classroom quest to use natural audio.'});
      const response = await fetchUpstream('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + env.BLOCKQUEST_LLM_API_KEY},
        body: JSON.stringify({
          model: env.BLOCKQUEST_TTS_MODEL || 'tts-1', voice: 'nova',
          input: input.text.trim(), speed: input.speed, response_format: 'mp3',
        }),
      });
      if (response.ok && response.body) {
        return new Response(response.body, {
          headers: {'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store'},
        });
      }
      await response.body?.cancel().catch(() => {});
    } catch {}
    return json(503, {error: 'Natural audio is unavailable.'});
  };
}
