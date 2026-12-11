export const symbols = { '/': '÷', '*': '×', '-': '−' };

const calculate = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => b === 0 ? NaN : a / b,
};
const format = value => Number.isFinite(value)
  ? String(Number(value.toPrecision(12))).replace('.', ',') : 'Ошибка';

export class Calculator {
  #input = '0';
  #left = null;
  #operator = null;
  #leftLabel = '';
  #completed = '';
  #percentLabel = '';
  #fresh = true;
  #memory = 0;

  press(key) {
    if (key === 'AC') this.#clear();
    else if (/^[0-9,]$/.test(key)) this.#enter(key);
    else if (Object.hasOwn(calculate, key) && Number.isFinite(this.#number)) this.#chooseOperator(key);
    else if (key === '=' && this.#operator && !this.#fresh) this.#equals();
    else if (key === '%' && (!this.#operator || !this.#fresh) && Number.isFinite(this.#number)) this.#percent();
    else this.#useMemory(key);
    return this.state;
  }

  get state() {
    return {
      value: this.#input,
      expression: this.#operator
        ? this.#operation(this.#fresh ? '' : this.#rightLabel)
        : this.#completed || this.#percentLabel,
    };
  }

  get #number() { return Number(this.#input.replace(',', '.')); }
  get #rightLabel() { return this.#percentLabel || this.#input; }

  #operation(right = '') {
    const sign = symbols[this.#operator] ?? this.#operator;
    return this.#leftLabel + ' ' + sign + (right ? ' ' + right : '');
  }

  #clear() {
    this.#input = '0';
    this.#left = this.#operator = null;
    this.#fresh = true;
    this.#leftLabel = this.#completed = this.#percentLabel = '';
  }

  #enter(key) {
    if (this.#fresh || this.#percentLabel || this.#input === 'Ошибка' || this.#input.includes('e')) {
      this.#input = '0';
    }
    this.#completed = this.#percentLabel = '';
    this.#fresh = false;
    if (key === ',') {
      if (!this.#input.includes(',')) this.#input += ',';
    } else if (this.#input === '0') {
      this.#input = key;
    } else if (this.#input.replace(',', '').replace('-', '').length < 12) {
      this.#input += key;
    }
  }

  #evaluate() {
    this.#input = format(calculate[this.#operator](this.#left, this.#number));
  }

  #chooseOperator(key) {
    if (this.#operator && !this.#fresh) {
      this.#completed = this.#operation(this.#rightLabel);
      this.#evaluate();
    }
    if (this.#input === 'Ошибка') {
      this.#left = this.#operator = null;
      this.#fresh = true;
      this.#percentLabel = '';
      return;
    }
    if (!this.#operator || !this.#fresh) {
      this.#leftLabel = this.#percentLabel && !this.#operator ? format(this.#number) : this.#input;
    }
    this.#left = this.#number;
    this.#operator = key;
    this.#fresh = true;
    this.#completed = this.#percentLabel = '';
  }

  #equals() {
    this.#completed = this.#operation(this.#rightLabel) + ' =';
    this.#evaluate();
    this.#left = this.#operator = null;
    this.#fresh = true;
    this.#percentLabel = '';
  }

  #percent() {
    this.#percentLabel = this.#input + '%';
    this.#completed = '';
    const ratio = this.#number / 100;
    const relative = this.#operator === '+' || this.#operator === '-';
    this.#input = format(relative ? this.#left * ratio : ratio);
  }

  #useMemory(key) {
    switch (key) {
      case 'MC':
        this.#memory = 0;
        break;
      case 'MR':
        this.#input = format(this.#memory);
        this.#fresh = false;
        this.#completed = this.#percentLabel = '';
        break;
      case 'MS':
      case 'M+':
      case 'M-': {
        const value = this.#number;
        if (!Number.isFinite(value)) break;
        if (key === 'MS') this.#memory = value;
        if (key === 'M+') this.#memory += value;
        if (key === 'M-') this.#memory -= value;
        break;
      }
    }
  }
}
