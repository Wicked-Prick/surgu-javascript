(() => {
  'use strict';
  const { byCode, filterCurrencies, createConverter } = window.converter;
  const model = createConverter();
  const mainScreen = document.querySelector('#main-screen');
  const pickerScreen = document.querySelector('#picker-screen');
  const fieldRows = [...document.querySelectorAll('.currency-field')];
  const chooseButtons = [...document.querySelectorAll('[data-choose]')];
  const amountButtons = [...document.querySelectorAll('[data-field]')];
  const search = document.querySelector('#search');
  const list = document.querySelector('#currency-list');
  let choosing = null;
  let renderedQuery = null;

  function renderMain() {
    const { active, codes, amounts } = model.state;
    for (let i = 0; i < 2; i++) {
      const currency = byCode.get(codes[i]);
      fieldRows[i].classList.toggle('active', active === i);
      const label = document.createElement('span');
      label.className = 'currency-label';
      const code = document.createElement('strong');
      code.textContent = currency.CharCode;
      const name = document.createElement('small');
      name.textContent = currency.Name;
      label.append(code, name);
      const arrow = document.createElement('span');
      arrow.textContent = '›';
      arrow.className = 'arrow';
      arrow.setAttribute('aria-hidden', 'true');
      chooseButtons[i].replaceChildren(label, arrow);
      chooseButtons[i].setAttribute('aria-label', 'Выбрать валюту: ' + currency.Name);
      amountButtons[i].textContent = amounts[i] + ' ' + currency.Symbol;
      amountButtons[i].setAttribute('aria-pressed', String(active === i));
      amountButtons[i].setAttribute('aria-label', 'Сумма: ' + amounts[i] + ', ' + currency.Name);
    }
  }

  function renderPicker() {
    if (choosing === null) return;
    // change also fires on blur; keep the clicked row if input already rendered it.
    const query = search.value;
    if (renderedQuery === query) return;
    const matches = filterCurrencies(query);
    const fragment = document.createDocumentFragment();
    for (const currency of matches) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.currency = currency.CharCode;
      button.setAttribute('aria-pressed', String(model.state.codes.includes(currency.CharCode)));
      const name = document.createElement('small');
      name.textContent = currency.Name;
      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = currency.CharCode;
      const label = document.createElement('span');
      label.className = 'currency-label';
      label.append(code, name);
      const check = document.createElement('span');
      check.className = 'check';
      check.setAttribute('aria-hidden', 'true');
      if (model.state.codes.includes(currency.CharCode)) check.textContent = '✓';
      button.append(label, check);
      item.append(button);
      fragment.append(item);
    }
    if (!matches.length) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'Валюты не найдены';
      fragment.append(empty);
    }
    list.replaceChildren(fragment);
    renderedQuery = query;
  }

  function openPicker(index) {
    choosing = index;
    renderedQuery = null;
    search.value = '';
    mainScreen.hidden = true;
    pickerScreen.hidden = false;
    renderPicker();
    search.focus();
  }

  function closePicker() {
    const previous = choosing;
    choosing = null;
    pickerScreen.hidden = true;
    mainScreen.hidden = false;
    renderMain();
    chooseButtons[previous]?.focus();
  }

  for (let i = 0; i < 2; i++) {
    chooseButtons[i].addEventListener('click', () => openPicker(i));
    amountButtons[i].addEventListener('click', () => { model.selectField(i); renderMain(); });
  }
  search.addEventListener('input', renderPicker);
  search.addEventListener('change', renderPicker);
  document.querySelector('#back').addEventListener('click', closePicker);
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-currency]');
    if (!button || choosing === null) return;
    model.selectCurrency(choosing, button.dataset.currency);
    closePicker();
  });
  document.querySelector('#keypad').addEventListener('click', event => {
    const button = event.target.closest('[data-key]');
    if (!button) return;
    model.press(button.dataset.key);
    renderMain();
  });
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (choosing !== null) {
      if (event.key === 'Escape') { event.preventDefault(); closePicker(); }
      return;
    }
    const key = { '.': ',', Escape: 'AC' }[event.key] ?? event.key;
    if (!/^[0-9,]$/.test(key) && key !== 'AC' && key !== 'Backspace') return;
    event.preventDefault();
    model.press(key);
    renderMain();
  });
  renderMain();
})();
