const MAX_SOURCE = 20_000;
const REQUEST_LIMIT = 128 * 1024;
const RESPONSE_LIMIT = 256 * 1024;

export function json(status, body, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {'cache-control': 'no-store', ...extraHeaders},
  });
}

export async function readJson(message, limit) {
  const reader = message.body?.getReader();
  if (!reader) throw new Error('Empty JSON body.');
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error('JSON body exceeds the allowed size.');
      text += decoder.decode(value, {stream: true});
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Enforce every keyword in the project's schema. Fail at startup if the
// contract adds a keyword this validator does not implement.
function compileSchema(schema) {
  const keywords = {
    object: ['type', 'properties', 'required', 'additionalProperties'],
    array: ['type', 'items', 'minItems', 'maxItems'],
    string: ['type', 'minLength', 'maxLength', 'enum'],
    integer: ['type', 'enum'],
  };
  if (!Object.hasOwn(keywords, schema.type) ||
      Object.keys(schema).some(key => !keywords[schema.type].includes(key))) {
    throw new Error('Unsupported game config schema keyword.');
  }
  const fields = Object.entries(schema.properties || {}).map(([key, child]) => [key, compileSchema(child)]);
  const item = schema.items && compileSchema(schema.items);
  return function validate(value) {
    switch (schema.type) {
      case 'object':
        return value !== null && typeof value === 'object' && !Array.isArray(value) &&
          (schema.required || []).every(key => Object.hasOwn(value, key)) &&
          (schema.additionalProperties !== false || Object.keys(value).every(key => Object.hasOwn(schema.properties, key))) &&
          fields.every(([key, validateField]) => !Object.hasOwn(value, key) || validateField(value[key]));
      case 'array':
        return Array.isArray(value) && value.length >= (schema.minItems ?? 0) &&
          value.length <= (schema.maxItems ?? Infinity) && value.every(item);
      case 'string': {
        if (typeof value !== 'string' || (schema.enum && !schema.enum.includes(value))) return false;
        const length = Array.from(value).length;
        return length >= (schema.minLength ?? 0) && length <= (schema.maxLength ?? Infinity);
      }
      case 'integer':
        return Number.isInteger(value) && (!schema.enum || schema.enum.includes(value));
    }
  };
}

export function buildParserRequest(input, systemPrompt, schema, model) {
  return {
    model,
    store: false,
    messages: [
      {role: 'system', content: systemPrompt},
      {role: 'user', content: JSON.stringify({
        subject: input.subject, topic: input.topic,
        ...(input.language && {language: input.language}), sourceMaterial: input.text,
      })},
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {name: 'blockquest_game_state', strict: true, schema},
    },
  };
}

export function createQuestEndpoint({systemPrompt, schema, validateConfig, subjects, authorize, fetchUpstream = fetch}) {
  const validateSchema = compileSchema(schema);
  return async function generateQuest(request, env) {
    if (request.method !== 'POST') return json(405, {error: 'Use POST to generate a quest.'}, {allow: 'POST'});
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) ||
        request.headers.get('sec-fetch-site') === 'cross-site') {
      return json(403, {error: 'Generate quests from the BlockQuest page.'});
    }
    if (authorize && !authorize(request, env)) {
      return json(401, {error: 'Unlock Teacher Mode to generate a quest.'});
    }
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return json(415, {error: 'Send a JSON request.'});
    }
    let input;
    try {
      input = await readJson(request, REQUEST_LIMIT);
    } catch {
      return json(400, {error: 'Send lesson text in a valid JSON request.'});
    }
    if (!input || typeof input.text !== 'string' || !input.text.trim() ||
        input.text.length > MAX_SOURCE || input.text.includes('\0') ||
        typeof input.subject !== 'string' || !Object.hasOwn(subjects, input.subject) ||
        typeof input.topic !== 'string' || !subjects[input.subject].includes(input.topic) ||
        (input.language !== undefined && !['en-GB', 'en-US', 'nb-NO', 'no-NO', 'sv-SE'].includes(input.language))) {
      return json(422, {error: 'Choose a subject and topic and provide up to 20,000 characters of lesson text.'});
    }

    const {BLOCKQUEST_LLM_URL: endpoint, BLOCKQUEST_LLM_MODEL: model, BLOCKQUEST_LLM_API_KEY: key} = env;
    if (!endpoint || !model) {
      return json(503, {code: 'llm_unavailable', error: 'AI generation is unavailable on this server.'});
    }
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    } catch {
      return json(502, {error: 'The configured AI endpoint must be an HTTPS URL.'});
    }

    let response;
    const timeout = AbortSignal.timeout(35_000);
    const signal = AbortSignal.any([request.signal, timeout]);
    try {
      response = await fetchUpstream(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {'content-type': 'application/json', ...(key ? {authorization: 'Bearer ' + key} : {})},
        body: JSON.stringify(buildParserRequest(input, systemPrompt, schema, model)),
      });
    } catch {
      return json(503, {code: 'llm_unavailable', error: 'The AI service could not be reached.'});
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if ([503, 504].includes(response.status)) {
        return json(503, {code: 'llm_unavailable', error: 'The AI service is temporarily unavailable.'});
      }
      if (response.status === 429) return json(429, {error: 'The AI service is busy or has reached its limit. Try again later.'});
      return json(502, {error: 'The AI service rejected the request. Check the server’s endpoint, model and credentials.'});
    }

    try {
      const completion = await readJson(response, RESPONSE_LIMIT);
      const choice = completion?.choices?.[0];
      if (choice?.message?.refusal) {
        return json(422, {error: 'The AI service declined to generate a quest. Try a different excerpt.'});
      }
      if (choice?.finish_reason !== 'stop' || typeof choice?.message?.content !== 'string') throw new Error();
      const result = JSON.parse(choice.message.content);
      if (!validateSchema(result)) throw new Error();
      if (!result.gameConfig.evidence.every(item => input.text.includes(item.quote))) throw new Error();
      return json(200, {gameConfig: validateConfig(result.gameConfig, input.text)});
    } catch {
      if (timeout.aborted) {
        return json(503, {code: 'llm_unavailable', error: 'The AI service timed out.'});
      }
      return json(502, {error: 'The AI returned an invalid quest. Try again or use a shorter excerpt.'});
    }
  };
}
