const assert = require('node:assert/strict');
const { test } = require('node:test');
const cases = require('./cases.cjs');

const model = import('./calculator.mjs');

for (const [sequence, value, expression] of cases) {
  test(sequence, async () => {
    const { Calculator } = await model;
    const calculator = new Calculator();
    for (const key of sequence.split(' ')) calculator.press(key);
    assert.equal(calculator.state.value, value);
    if (expression !== undefined) assert.equal(calculator.state.expression, expression);
  });
}

test('instances keep state and memory separate', async () => {
  const { Calculator } = await model;
  const first = new Calculator(), second = new Calculator();
  first.press('7');
  first.press('MS');
  assert.deepEqual(second.press('MR'), { value: '0', expression: '' });
  assert.deepEqual(first.press('MR'), { value: '7', expression: '' });
});
