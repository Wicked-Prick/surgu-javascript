import { symbols } from './calculator.mjs';

const names = { '/': 'Разделить', '*': 'Умножить', '-': 'Вычесть', '+': 'Сложить',
  '=': 'Равно', '%': 'Процент', ',': 'Десятичная запятая', AC: 'Очистить ввод',
  MC: 'Очистить память', MR: 'Прочитать из памяти', MS: 'Записать в память',
  'M+': 'Прибавить к памяти', 'M-': 'Вычесть из памяти' };

const keys = ['M+', 'M-', 'MR', 'MS', 'AC', 'MC', '%', '/',
  '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', ',', '='];

export function mountCalculator(doc, calculator) {
  const display = doc.querySelector('#display');
  const expression = doc.querySelector('#expression');
  const toolbar = doc.querySelector('#keys');
  const render = state => {
    expression.textContent = state.expression;
    display.textContent = state.value;
    display.classList.toggle('long', state.value.length > 8);
  };

  for (const key of keys) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = symbols[key] ?? key;
    if (names[key]) button.setAttribute('aria-label', names[key]);
    button.className = key === '0' ? 'zero' : ['+', '-', '*', '/', '='].includes(key)
      ? 'operator' : names[key] && key !== ',' ? 'system' : '';
    button.addEventListener('click', () => render(calculator.press(key)));
    toolbar.append(button);
  }
  render(calculator.state);
}
