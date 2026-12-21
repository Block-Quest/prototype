const assert = require('node:assert/strict');
const {test} = require('node:test');

test('TTS admits authorized reading speeds and passes through the upstream audio stream', async () => {
  const {createTtsEndpoint} = await import('../backend/tts-endpoint.mjs');
  let stream;
  let calls = 0;
  const endpoint = createTtsEndpoint({
    authorize: (_, request) => request.headers.get('authorization') === 'Bearer classroom-session',
    async fetchUpstream(url, options) {
      calls++;
      assert.equal(url, 'https://api.openai.com/v1/audio/speech');
      assert.equal(options.headers.Authorization, 'Bearer fixture-provider-key');
      assert.deepEqual(JSON.parse(options.body), {
        model: 'tts-1', voice: 'nova', input: 'Hei der!', speed: 0.95, response_format: 'mp3',
      });
      return new Response(new ReadableStream({start(controller) { stream = controller; }}), {
        headers: {'Content-Type': 'audio/mpeg'},
      });
    },
  });
  const request = (speed, token, origin = 'https://classroom.example') =>
    new Request('https://classroom.example/api/tts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', origin, ...(token && {Authorization: 'Bearer ' + token})},
      body: JSON.stringify({text: 'Hei der!', speed}),
    });
  const env = {BLOCKQUEST_LLM_API_KEY: 'fixture-provider-key'};
  assert.equal((await endpoint(request(0.95), env)).status, 401);
  assert.equal((await endpoint(request(2, 'classroom-session'), env)).status, 422);
  assert.equal((await endpoint(request(0.95, 'classroom-session', 'https://elsewhere.example'), env)).status, 403);
  assert.equal((await endpoint(request(0.95, 'classroom-session'), {})).status, 503);
  assert.equal(calls, 0);
  const audio = await endpoint(request(0.95, 'classroom-session'), env);
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  const reader = audio.body.getReader();
  stream.enqueue(Uint8Array.of(42));
  assert.deepEqual((await reader.read()).value, Uint8Array.of(42));
  stream.close();
  assert.equal((await reader.read()).done, true);
});
