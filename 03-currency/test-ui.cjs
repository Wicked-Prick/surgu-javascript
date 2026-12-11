const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');

class Element {
  constructor() {
    this.dataset = {};
    this.attrs = {};
    this.textContent = '';
    this.children = [];
    this.handlers = {};
    this.hidden = false;
    this.value = '';
    this.classes = new Set();
    this.classList = {
      toggle: (cls, add) => add ? this.classes.add(cls) : this.classes.delete(cls)
    };
  }
  addEventListener(type, fn) { this.handlers[type] = fn; }
  dispatch(type, data = {}) { this.handlers[type]({ target: this, preventDefault() {}, ...data }); }
  focus() {}
  append(...items) { this.children.push(...items); }
  setAttribute(name, value) { this.attrs[name] = value; }
  replaceChildren(...nodes) { this.children = nodes.length === 1 ? nodes[0].children : nodes; }
  closest(selector) {
    return (selector === '[data-key]' && this.dataset.key !== undefined ||
            selector === '[data-currency]' && this.dataset.currency !== undefined) ? this : null;
  }
}
const refs = new Map(['main-screen','picker-screen','search','currency-list','back','keypad']
  .map(key => ['#' + key, new Element()]));
const rows = [new Element(), new Element()];
const pick = [new Element(), new Element()];
const field = [new Element(), new Element()];
const doc = Object.assign(new Element(), {
  querySelector: key => refs.get(key),
  querySelectorAll: key => ({'.currency-field': rows, '[data-choose]': pick, '[data-field]': field})[key],
  createElement: () => new Element(),
  createDocumentFragment: () => new Element()
});
refs.get('#picker-screen').hidden = true;

const context = { document: doc };
context.window = context;
vm.createContext(context);
const html = read('index.html');
for (const [, file] of html.matchAll(/<script defer src="([^"]+)"><\/script>/g)) {
  vm.runInContext(read(file), context, { filename: file });
}

const press = key => {
  const button = new Element();
  button.dataset.key = key;
  refs.get('#keypad').dispatch('click', { target: button });
};
assert.equal(field[0].textContent, '7500 ₽');
assert.equal(field[1].textContent, '100 $');
assert.ok(rows[0].classes.has('active'));
field[1].dispatch('click');
assert.equal(field[1].attrs['aria-pressed'], 'true');
for (const key of ['AC', '2', '0']) press(key);
assert.equal(field[0].textContent, '1500 ₽');
assert.equal(field[1].textContent, '20 $');

pick[0].dispatch('click');
assert.ok(refs.get('#main-screen').hidden);
const search = refs.get('#search');
const list = refs.get('#currency-list');
assert.equal(list.children[0].children[0].attrs['aria-pressed'], 'true');
search.value = 'zzz';
search.dispatch('input');
assert.equal(list.children[0].textContent, 'Валюты не найдены');
search.value = 'jpy';
search.dispatch('change');
assert.equal(list.children.length, 1);
const result = list.children[0].children[0];
assert.equal(result.dataset.currency, 'JPY');
search.dispatch('input');
search.dispatch('change');
assert.strictEqual(list.children[0].children[0], result, 'blur must not replace the target row');
list.dispatch('click', {target: result});
assert.ok(refs.get('#picker-screen').hidden);
assert.equal(field[0].textContent, '3061,2244898 ¥');

field[0].dispatch('click');
for (const key of ['AC', '1', ',', '5']) press(key);
assert.equal(field[0].textContent, '1,5 ¥');
doc.dispatch('keydown', { key: 'Backspace' });
assert.equal(field[0].textContent, '1, ¥');
pick[1].dispatch('click');
assert.equal(search.value, '');
assert.ok(list.children.length > 1);
assert.equal(list.children.find(row => row.children[0]?.dataset.currency === 'JPY').children[0].attrs['aria-pressed'], 'true');
doc.dispatch('keydown', { key: 'Escape' });
assert.ok(refs.get('#picker-screen').hidden);
console.log('Проверена связка index.html → ui.js: ввод, обе стороны, поиск input/change, выбор, выход.');
