import assert from 'node:assert/strict';
import { convert, filterCurrencies, appendKey, CurrencyConverter } from './converter.mjs';
assert.equal(convert(7500, 'RUB', 'USD'), 100);
assert.equal(convert(100, 'USD', 'RUB'), 7500);
assert.equal(convert(100, 'JPY', 'RUB'), 49);
assert.equal(convert(49, 'RUB', 'JPY'), 100);
assert.equal(convert(80, 'RUB', 'RUB'), 80);
assert.equal(convert(0, 'USD', 'RUB'), 0);
assert.ok(Number.isNaN(convert(1, 'ABC', 'RUB')));
assert.ok(Number.isNaN(convert(-1, 'USD', 'RUB')));
assert.deepEqual(filterCurrencies('  юань ').map(v => v.CharCode), ['CNY']);
assert.deepEqual(filterCurrencies('jPy').map(v => v.CharCode), ['JPY']);
assert.deepEqual(filterCurrencies('$').map(v => v.CharCode), ['USD']);
assert.deepEqual(filterCurrencies('zzz'), []);
assert.equal(appendKey('0', ','), '0,');
assert.equal(appendKey('0,', ','), '0,');
assert.equal(appendKey('0,', '5'), '0,5');
assert.equal(appendKey('0,5', 'Backspace'), '0,');
assert.equal(appendKey('42', 'AC'), '0');
assert.equal(appendKey('123456789012', '3'), '123456789012');
const model = new CurrencyConverter();
assert.deepEqual(model.state.amounts, ['7500', '100']);
model.selectField(1);
for (const key of ['AC', '2', '0']) model.press(key);
assert.deepEqual(model.state.amounts, ['1500', '20']);
model.selectCurrency(0, 'JPY');
assert.equal(model.state.codes[0], 'JPY');
assert.ok(Math.abs(Number(model.state.amounts[0].replace(',', '.')) - 1500 / 0.49) < 1e-8);
model.selectCurrency(0, 'USD');
assert.deepEqual(model.state.amounts, ['20', '20']);
console.log('23 проверки конвертации, ввода, поиска и состояния выполнены.');
const tiny = new CurrencyConverter();
for (const key of ['AC', ',', ...'00000000001']) tiny.press(key);
assert.ok(Number(tiny.state.amounts[1].replace(',', '.')) > 0);
tiny.selectField(1);
tiny.press('Backspace');
tiny.press('4');
assert.ok(Number(tiny.state.amounts[1].replace(',', '.')) > 0);
assert.equal(convert(999999999999, 'CHF', 'CHF'), 999999999999);
assert.equal(appendKey('0,' + '0'.repeat(30), '0').length, 32);
console.log('Граничные проверки: ненулевая малая сумма и её редактирование, одинаковая валюта и длина ввода.');

const units = new Map([
  ['RUB', 1], ['USD', 75], ['EUR', 85], ['CNY', 10.5], ['GBP', 101],
  ['JPY', 0.49], ['KZT', 0.15], ['AMD', 0.195], ['CHF', 92],
  ['TRY', 1.85], ['INR', 0.88], ['AED', 20.4], ['BYN', 24]
]);
for (const [source, sourceRate] of units) {
  for (const [target, targetRate] of units) {
    const expected = 21.875 * sourceRate / targetRate;
    assert.ok(Math.abs(convert(21.875, source, target) / expected - 1) < 1e-12, source + ' → ' + target);
  }
}
console.log('Проверены все 169 валютных пар.');

const snapshot = model.state;
snapshot.codes[0] = 'INVALID';
snapshot.amounts[0] = 'INVALID';
assert.deepEqual(model.state, { active: 1, codes: ['USD', 'USD'], amounts: ['20', '20'] });
assert.deepEqual(new CurrencyConverter().state, { active: 0, codes: ['RUB', 'USD'], amounts: ['7500', '100'] });
