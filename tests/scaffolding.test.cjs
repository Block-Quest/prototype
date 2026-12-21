const assert = require('node:assert/strict');
const {test} = require('node:test');
const {QuestStore} = require('../dist/quest-store.js');
const {generate} = require('../dist/quest-generator.js');
const {createScanner} = require('../dist/quest-game.js');
const {taskFromConfig} = require('../dist/game-components.js');

function fixture() {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
  };
  return {store: new QuestStore(storage), storage};
}

function assign(store, id, text) {
  const quest = generate({subject: 'English', topic: 'Grammar', text}, id);
  store.saveDraft(quest);
  store.publish(id);
  return quest.tasks[0];
}

test('retries are isolated per obstacle, persist separately from progress and roll up by concept', () => {
  const {store, storage} = fixture();
  const first = assign(store, 'relay-a', 'Heat causes ice to melt. Rain causes rivers to rise.');
  const second = assign(store, 'relay-b', 'Cold causes water to freeze.');
  const bridge = assign(store, 'crossing', '1814: Constitution adopted\n1905: Independence declared');
  const staleProgress = store.progress('relay-a');
  assert.equal(store.recordFailure('relay-a', first.id, 0), 1);
  assert.equal(store.recordFailure('relay-a', first.id, 1), 1);
  assert.equal(store.recordFailure('relay-a', first.id, 0), 2);
  store.recordFailure('relay-b', second.id, 0);
  store.recordFailure('crossing', bridge.id, 0);
  store.saveProgress('relay-a', staleProgress);

  const reopened = new QuestStore(storage);
  assert.deepEqual(reopened.retryCounts('relay-a', first.id), {0: 2, 1: 1});
  assert.deepEqual(reopened.retrySummary().map(({concept, retries, quests, obstacles}) => (
    [concept, retries, quests, obstacles]
  )), [['Cause and effect', 4, 2, 3], ['Chronology', 1, 1, 1]]);
  assert.throws(() => reopened.recordFailure('relay-a', first.id, 2), /obstacle/);
  const completed = reopened.progress('relay-a');
  completed.answers[first.id] = {placed: [0], done: false};
  reopened.saveProgress('relay-a', completed);
  assert.equal(reopened.recordFailure('relay-a', first.id, 0), 2);
});

test('scanner unlocks on the second miss at one obstacle, deepens on the fourth, and reads only the clue', () => {
  const {store} = fixture();
  const task = assign(store, 'relay', 'Heat causes ice to melt. Rain causes rivers to rise.');
  const playerTask = taskFromConfig(task.gameConfig);
  const spoken = [];
  const doc = {createElement: tag => ({
    tag, children: [], append(...nodes) { this.children.push(...nodes); },
  })};
  const scanner = createScanner({ownerDocument: doc}, playerTask, {
    onFailure: index => store.recordFailure('relay', task.id, index),
    onRead: (...args) => spoken.push(args),
  });
  assert.equal(scanner.failed(0), '');
  assert.equal(scanner.failed(1), '');
  assert.equal(scanner.panel.hidden, true);
  assert.match(scanner.failed(0), /clue is available/);
  assert.equal(scanner.panel.hidden, false);
  assert.equal(spoken.length, 0);
  const [title, body, listen] = scanner.panel.children;
  assert.match(title.textContent, /terminal 1/i);
  assert.match(body.textContent, /first.*follows/i);
  const firstClue = body.textContent;
  scanner.failed(0);
  scanner.failed(0);
  assert.notEqual(body.textContent, firstClue);
  listen.onclick();
  assert.deepEqual(spoken, [[title.textContent, body.textContent, 'en-GB']]);
  assert.doesNotMatch(body.textContent, /heat|ice to melt|rain|rivers/i);
  scanner.solved(0);
  assert.equal(scanner.panel.hidden, true);
});
