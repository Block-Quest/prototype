const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

test('quest reader selects a matching local voice and leaves the transcript when one is missing', () => {
  const elements = new Map(['speechPause', 'speechStop', 'speechRate', 'speechStatus', 'speechText']
    .map(id => [id, {value: '0.9', setAttribute(name, value) { this[name] = value; }}]));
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
    {window, document, SpeechSynthesisUtterance});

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
});
