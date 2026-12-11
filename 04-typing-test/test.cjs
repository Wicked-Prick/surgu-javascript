'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('./core.js');
const { evaluate, createTest, generateText } = core;

test('правильная и ошибочная буквы, частично правильное слово', () => {
  const view = evaluate('кот дом', 'кат');
  assert.deepEqual(view.words[0].units.map(x => x.state), ['correct', 'wrong', 'correct']);
  assert.equal(view.words[0].mixed, true);
  assert.deepEqual(view.caret, { word: 0, char: 3 });
});

test('пропуск букв, лишний символ и двойной пробел видны отдельно', () => {
  const v = evaluate('кот дом лес', 'ко  домы лес');
  assert.equal(v.words[0].units[2].state, 'wrong');
  assert.equal(v.words[0].gaps[1].state, 'extra');
  assert.deepEqual(v.words[1].units[3], { char: 'ы', state: 'extra' });
  assert.equal(v.words[2].units[0].state, 'correct');
  assert.equal(v.extra, 2);
});

test('ведущий пробел — лишний, бэкспейс снимает ошибку', () => {
  assert.equal(evaluate('кот', ' кот').prefix[0].state, 'extra');
  assert.equal(evaluate('кот дом', 'кот  д').extra, 1);
  assert.equal(evaluate('кот дом', 'кот д').extra, 0);
});

test('таймер не течёт до первого ввода и замораживает результат в срок', () => {
  const session = createTest({ mode: 'time', size: 15 });
  const a = session.tick(5000);
  assert.equal(a.remaining, 15);
  assert.equal(a.phase, 'ready');
  assert.equal(session.input(a.target[0], 5000).phase, 'running');
  assert.equal(session.tick(19900).remaining, 1);
  const completed = session.tick(20500);
  assert.equal(completed.elapsed, 15000);
  assert.equal(completed.phase, 'finished');
  assert.equal(session.input('late', 22000).value, a.target[0]);
});

test('режим «По словам» заканчивается на последнем слове', () => {
  const session = createTest({ mode: 'words', size: 10 });
  const { target } = session.restart();
  assert.equal(target.split(' ').length, 10);
  assert.equal(session.input(target.slice(0, -1), 100).phase, 'running');
  assert.equal(session.tick(600000).phase, 'running');
  const end = session.input(target, 750000);
  assert.equal(end.phase, 'finished');
  assert.equal(end.accuracy, 100);
});

test('режим времени продлевает длинный текст без изменения уже набранного', () => {
  const session = createTest({ mode: 'time', size: 120 });
  const initial = session.restart();
  const next = session.input(initial.target, 1000);
  assert.equal(next.phase, 'running');
  assert.ok(next.target.startsWith(initial.target + ' '));
  assert.equal(next.target.split(' ').length, 320);
});

test('повтор сохраняет текст и режим, следующий тест меняет текст', () => {
  const session = createTest({ mode: 'words', size: 25 });
  const a = session.restart();
  session.input('x', 100);
  const replay = session.restart();
  assert.equal(a.target, replay.target);
  assert.equal(replay.value, '');
  assert.equal(replay.phase, 'ready');
  const b = session.next();
  assert.notEqual(a.target, b.target);
  assert.equal(b.mode, a.mode);
  assert.equal(b.size, a.size);
  assert.equal(b.target, generateText(1, 25));
});

test('экран приложения: режим, объём, ввод, повтор и следующий тест', () => {
  class Element {
    constructor() {
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.events = {};
      this.textContent = '';
      this.classList = { add: name => this.className += ' ' + name };
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    querySelectorAll() { return this.children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, fn) { this.events[name] = fn; }
    closest() { return this; }
    focus() {}
    getBoundingClientRect() { return { top: 0 }; }
  }
  const ids = ['typing', 'words', 'viewport', 'sizes', 'modes', 'target-text', 'counter',
    'instruction', 'intro', 'start', 'test-panel', 'results', 'speed', 'accuracy', 'elapsed', 'restart', 'next'];
  const els = Object.fromEntries(ids.map(id => [id, new Element()]));
  for (const mode of ['time', 'words']) {
    const button = new Element(); button.dataset.mode = mode; els.modes.append(button);
  }
  const document = { getElementById: id => els[id], createElement: () => new Element(),
    createDocumentFragment: () => new Element() };
  let timed;
  vm.runInNewContext(fs.readFileSync(require.resolve('./app.js'), 'utf8'), {
    document, TypingCore: core, getComputedStyle: () => ({ lineHeight: '28px' }),
    performance: { now: () => 100 }, setInterval: fn => { timed = fn; return 1; },
    clearInterval: () => { timed = undefined; }
  });
  assert.equal(els.counter.textContent, '30 с');
  els.modes.events.click({ target: els.modes.children[1] });
  els.sizes.events.click({ target: els.sizes.children[0] });
  assert.equal(els.counter.textContent, '1 / 10');
  els.start.events.click();
  assert.equal(els.intro.hidden, true);
  assert.equal(els['test-panel'].hidden, false);
  const text = els['target-text'].textContent;
  els.typing.value = text.slice(0, -1);
  els.typing.events.input({});
  assert.equal(typeof timed, 'function');
  els.typing.value = text;
  els.typing.events.input({});
  assert.equal(timed, undefined);
  assert.equal(els.results.hidden, false);
  assert.equal(els.accuracy.textContent, '100%');
  els.restart.events.click();
  assert.equal(els['target-text'].textContent, text);
  assert.equal(els.typing.disabled, false);
  els.next.events.click();
  assert.notEqual(els['target-text'].textContent, text);
  assert.equal(els.counter.textContent, '1 / 10');
});
