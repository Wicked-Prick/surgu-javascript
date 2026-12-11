import { CurrencyConverter } from './converter.mjs';

export class CurrencyConverterApp {
  #document;
  #model;
  #mainScreen;
  #pickerScreen;
  #fieldRows;
  #chooseButtons;
  #amountButtons;
  #search;
  #list;
  #choosing = null;
  #renderedQuery = null;

  constructor(document, model = new CurrencyConverter()) {
    this.#document = document;
    this.#model = model;
    this.#mainScreen = document.querySelector('#main-screen');
    this.#pickerScreen = document.querySelector('#picker-screen');
    this.#fieldRows = [...document.querySelectorAll('.currency-field')];
    this.#chooseButtons = [...document.querySelectorAll('[data-choose]')];
    this.#amountButtons = [...document.querySelectorAll('[data-field]')];
    this.#search = document.querySelector('#search');
    this.#list = document.querySelector('#currency-list');
    this.#bindEvents();
    this.#renderMain();
  }

  #bindEvents() {
    for (let i = 0; i < 2; i++) {
      this.#chooseButtons[i].addEventListener('click', () => this.#openPicker(i));
      this.#amountButtons[i].addEventListener('click', () => { this.#model.selectField(i); this.#renderMain(); });
    }
    this.#search.addEventListener('input', () => this.#renderPicker());
    this.#search.addEventListener('change', () => this.#renderPicker());
    this.#document.querySelector('#back').addEventListener('click', () => this.#closePicker());
    this.#list.addEventListener('click', event => {
      const button = event.target.closest('[data-currency]');
      if (!button || this.#choosing === null) return;
      this.#model.selectCurrency(this.#choosing, button.dataset.currency);
      this.#closePicker();
    });
    this.#document.querySelector('#keypad').addEventListener('click', event => {
      const button = event.target.closest('[data-key]');
      if (!button) return;
      this.#model.press(button.dataset.key);
      this.#renderMain();
    });
    this.#document.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.#choosing !== null) {
        if (event.key === 'Escape') { event.preventDefault(); this.#closePicker(); }
        return;
      }
      const key = { '.': ',', Escape: 'AC' }[event.key] ?? event.key;
      if (!/^[0-9,]$/.test(key) && key !== 'AC' && key !== 'Backspace') return;
      event.preventDefault();
      this.#model.press(key);
      this.#renderMain();
    });
  }

  #renderMain() {
    const { active, codes, amounts } = this.#model.state;
    for (let i = 0; i < 2; i++) {
      const currency = this.#model.currency(codes[i]);
      this.#fieldRows[i].classList.toggle('active', active === i);
      const label = this.#document.createElement('span');
      label.className = 'currency-label';
      const code = this.#document.createElement('strong');
      code.textContent = currency.CharCode;
      const name = this.#document.createElement('small');
      name.textContent = currency.Name;
      label.append(code, name);
      const arrow = this.#document.createElement('span');
      arrow.textContent = '›';
      arrow.className = 'arrow';
      arrow.setAttribute('aria-hidden', 'true');
      this.#chooseButtons[i].replaceChildren(label, arrow);
      this.#chooseButtons[i].setAttribute('aria-label', 'Выбрать валюту: ' + currency.Name);
      this.#amountButtons[i].textContent = amounts[i] + ' ' + currency.Symbol;
      this.#amountButtons[i].setAttribute('aria-pressed', String(active === i));
      this.#amountButtons[i].setAttribute('aria-label', 'Сумма: ' + amounts[i] + ', ' + currency.Name);
    }
  }

  #renderPicker() {
    if (this.#choosing === null) return;
    // change also fires on blur; keep the clicked row if input already rendered it.
    const query = this.#search.value;
    if (this.#renderedQuery === query) return;
    const { codes } = this.#model.state;
    const matches = this.#model.search(query);
    const fragment = this.#document.createDocumentFragment();
    for (const currency of matches) {
      const item = this.#document.createElement('li');
      const button = this.#document.createElement('button');
      button.type = 'button';
      button.dataset.currency = currency.CharCode;
      button.setAttribute('aria-pressed', String(codes.includes(currency.CharCode)));
      const name = this.#document.createElement('small');
      name.textContent = currency.Name;
      const code = this.#document.createElement('span');
      code.className = 'code';
      code.textContent = currency.CharCode;
      const label = this.#document.createElement('span');
      label.className = 'currency-label';
      label.append(code, name);
      const check = this.#document.createElement('span');
      check.className = 'check';
      check.setAttribute('aria-hidden', 'true');
      if (codes.includes(currency.CharCode)) check.textContent = '✓';
      button.append(label, check);
      item.append(button);
      fragment.append(item);
    }
    if (!matches.length) {
      const empty = this.#document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'Валюты не найдены';
      fragment.append(empty);
    }
    this.#list.replaceChildren(fragment);
    this.#renderedQuery = query;
  }

  #openPicker(index) {
    this.#choosing = index;
    this.#renderedQuery = null;
    this.#search.value = '';
    this.#mainScreen.hidden = true;
    this.#pickerScreen.hidden = false;
    this.#renderPicker();
    this.#search.focus();
  }

  #closePicker() {
    const previous = this.#choosing;
    this.#choosing = null;
    this.#pickerScreen.hidden = true;
    this.#mainScreen.hidden = false;
    this.#renderMain();
    this.#chooseButtons[previous]?.focus();
  }
}
