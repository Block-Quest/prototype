const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createDrag} = require('../dist/game-ui.js');

function fixture() {
  let captured;
  let hit = null;
  let frame;
  const calls = [];
  const classes = new Set();
  const classList = {add: name => classes.add(name), remove: name => classes.delete(name)};
  const target = {classList, closest: () => target};
  const source = {
    classList,
    setPointerCapture: id => { captured = id; },
    hasPointerCapture: id => captured === id,
    releasePointerCapture: () => { captured = null; },
  };
  const drag = createDrag({
    contains: node => node === target,
    ownerDocument: {
      defaultView: {
        innerHeight: 700,
        requestAnimationFrame: callback => { frame = callback; return 1; },
        cancelAnimationFrame: () => { frame = undefined; },
      },
      elementFromPoint: () => hit,
      getElementById: () => null,
    },
  }, '[data-slot]', {
    onSelect: () => calls.push('select'),
    onLift: () => calls.push('lift'),
    onMove: () => calls.push('move'),
    onEnd: () => calls.push('end'),
    onDrop: () => calls.push('drop'),
    onMiss: () => calls.push('miss'),
    onGesture() {},
  });
  const point = (pointerId = 1, clientX = 0, overrides = {}) => ({
    pointerId, clientX, clientY: 200, isPrimary: true, button: 0, pointerType: 'touch',
    preventDefault() {}, ...overrides,
  });
  drag.bind(source, 'test-piece');
  return {source, target, classes, calls, point, drag, aim: () => { hit = target; }, paint: () => frame()};
}

test('touch dragging ignores another pointer and consumes only its compatibility click', () => {
  const {source, classes, calls, point, aim, paint} = fixture();
  source.onpointerdown(point());
  source.onpointermove(point(2, 20));
  source.onpointerup(point(2, 20));
  assert.deepEqual(calls, []);
  source.onpointermove(point(1, 15));
  aim();
  paint();
  assert.ok(classes.has('drop-hover'));
  source.onpointerup(point(1, 15));
  source.onclick({detail: 1});
  assert.deepEqual(calls, ['lift', 'move', 'end', 'drop']);
  assert.ok(!classes.has('drop-hover'));
  source.onclick({detail: 0});
  assert.equal(calls.at(-1), 'select');
});

test('lost capture clears the drag and a later tap can select normally', () => {
  const {source, classes, calls, point, aim, paint} = fixture();
  source.onpointerdown(point());
  source.onpointermove(point(1, 20));
  aim();
  paint();
  source.onlostpointercapture(point());
  assert.deepEqual(calls, ['lift', 'move', 'end']);
  assert.equal(classes.size, 0);
  source.onpointerdown(point(2));
  source.onpointermove(point(2, 3));
  source.onpointerup(point(2, 3));
  source.onclick({detail: 1});
  assert.equal(calls.at(-1), 'select');
});
