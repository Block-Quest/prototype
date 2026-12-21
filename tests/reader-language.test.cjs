const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

test('quest reader selects a matching local voice and leaves the transcript when one is missing', async () => {
  const elements = new Map(['speechPause', 'speechStop', 'speechRate', 'speechStatus', 'speechText']
    .map(id => [id, {value: '0.95', setAttribute(name, value) { this[name] = value; }, getAttribute(name) { return this[name]; }}]));
  const events = {};
  const utterances = [];
  const voices = ['en-GB', 'en-US', 'no-NO', 'sv-SE'].map(lang => ({lang, localService: true}));
  voices.push({lang: 'nb-NO', localService: false});
  const document = {
    documentElement: {dataset: {blockquestMode: 'classroom'}},
    querySelectorAll: () => [],
    getElementById: id => elements.get(id),
    addEventListener: (name, callback) => { events[name] = callback; },
  };
  const SpeechSynthesisUtterance = function(text) { this.text = text; };
  const window = {
    SpeechSynthesisUtterance,
    addEventListener() {},
    speechSynthesis: {
      getVoices: () => voices,
      addEventListener() {},
      cancel() {},
      resume() {},
      speak: utterance => { utterances.push(utterance); },
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../dist/read-aloud.js'), 'utf8'),
    {window, document, SpeechSynthesisUtterance, AbortController, AbortSignal, URL});

  const speak = language => events['bq-read']({detail: {language, title: 'Mission', text: '1 → ___'}});
  assert.equal(utterances.length, 0);
  speak('nb-NO');
  assert.equal(utterances.at(-1).voice.lang, 'no-NO');
  assert.equal(utterances.at(-1).text, '1, deretter tomrom');
  speak('sv-SE');
  assert.equal(utterances.at(-1).voice.lang, 'sv-SE');
  assert.equal(utterances.at(-1).text, '1, sedan lucka');
  speak('en-US');
  assert.equal(utterances.at(-1).voice.lang, 'en-US');
  speak();
  assert.equal(utterances.at(-1).voice.lang, 'en-GB');

  voices.splice(3, 1);
  speak('sv-SE');
  assert.equal(utterances.length, 4);
  assert.equal(elements.get('speechText').lang, 'sv-SE');
  assert.match(elements.get('speechStatus').textContent, /No installed Swedish/);
  let played = 0, paused = 0;
  window.Audio = class {
    play() { played++; return Promise.resolve(); }
    pause() { paused++; }
    removeAttribute() {}
  };
  window.fetch = async (path, request) => {
    assert.equal(path, '/api/tts');
    assert.equal(JSON.parse(request.body).speed, 0.95);
    return new Response(new Uint8Array([0x49, 0x44, 0x33]), {headers: {'Content-Type': 'audio/mpeg'}});
  };
  const speakWithSession = () => events['bq-read']({detail: {
    language: 'nb-NO', title: 'Mission', text: 'Hei der!', token: 'test-session',
  }});
  speakWithSession();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(played, 1);
  assert.equal(utterances.length, 4);
  elements.get('speechPause').onclick();
  assert.equal(paused, 1);
  elements.get('speechPause').onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(played, 2);
  events.taskchange();
  assert.equal(paused, 2);
  window.fetch = async () => new Response(null, {status: 503});
  speakWithSession();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(utterances.at(-1).lang, 'no-NO');
  assert.equal(utterances.length, 5);

});
