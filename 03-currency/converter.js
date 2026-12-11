(function (global) {
  'use strict';
  // Учебный статический набор; Value — рубли за Nominal единиц.
  const currencies = [
    { CharCode: 'RUB', Name: 'Российский рубль', Symbol: '₽', Nominal: 1, Value: 1 },
    { CharCode: 'USD', Name: 'Доллар США', Symbol: '$', Nominal: 1, Value: 75 },
    { CharCode: 'EUR', Name: 'Евро', Symbol: '€', Nominal: 1, Value: 85 },
    { CharCode: 'CNY', Name: 'Китайский юань', Symbol: '¥', Nominal: 1, Value: 10.5 },
    { CharCode: 'GBP', Name: 'Фунт стерлингов', Symbol: '£', Nominal: 1, Value: 101 },
    { CharCode: 'JPY', Name: 'Японская иена', Symbol: '¥', Nominal: 100, Value: 49 },
    { CharCode: 'KZT', Name: 'Казахстанский тенге', Symbol: '₸', Nominal: 100, Value: 15 },
    { CharCode: 'AMD', Name: 'Армянский драм', Symbol: '֏', Nominal: 100, Value: 19.5 },
    { CharCode: 'CHF', Name: 'Швейцарский франк', Symbol: 'CHF', Nominal: 1, Value: 92 },
    { CharCode: 'TRY', Name: 'Турецкая лира', Symbol: '₺', Nominal: 10, Value: 18.5 },
    { CharCode: 'INR', Name: 'Индийская рупия', Symbol: '₹', Nominal: 100, Value: 88 },
    { CharCode: 'AED', Name: 'Дирхам ОАЭ', Symbol: 'د.إ', Nominal: 1, Value: 20.4 },
    { CharCode: 'BYN', Name: 'Белорусский рубль', Symbol: 'Br', Nominal: 1, Value: 24 }
  ];
  const byCode = new Map(currencies.map(currency => [currency.CharCode, currency]));
  const parseAmount = text => Number(String(text).replace(',', '.'));
  const standardFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 8, useGrouping: false });
  const smallFormat = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 8, useGrouping: false });
  function formatResult(amount) {
    // Малые суммы оставляем десятичными: иначе 0,00000001 ₽ превращается в «0 $».
    return (amount > 0 && amount < 0.0001 ? smallFormat : standardFormat).format(amount);
  }

  function convert(amount, from, to) {
    const source = byCode.get(from);
    const target = byCode.get(to);
    if (!source || !target || !Number.isFinite(amount) || amount < 0) return NaN;
    return amount * ((source.Value / source.Nominal) / (target.Value / target.Nominal));
  }

  function filterCurrencies(query) {
    const term = query.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
    return currencies.filter(item => [item.CharCode, item.Name, item.Symbol].some(value =>
      value.toLocaleLowerCase('ru').replaceAll('ё', 'е').includes(term)));
  }

  function appendKey(text, key) {
    if (key === 'AC') return '0';
    if (key === 'Backspace') return text.slice(0, -1) || '0';
    if (key === ',') return text.includes(',') ? text : text + ',';
    if (!/^[0-9]$/.test(key)) return text;
    const significant = text.replace(',', '').replace(/^0+/, '');
    if (text.length >= 32 || significant.length >= 12) return text;
    return text === '0' ? key : text + key;
  }

  function createConverter() {
    const state = { codes: ['RUB', 'USD'], amounts: ['7500', '100'], active: 0 };
    function recalculate() {
      const i = state.active;
      const j = 1 - i;
      const converted = convert(parseAmount(state.amounts[i]), state.codes[i], state.codes[j]);
      state.amounts[j] = Number.isFinite(converted) ? formatResult(converted) : '—';
    }
    function selectField(index) {
      if (index !== 0 && index !== 1) return;
      state.active = index;
    }
    function selectCurrency(index, code) {
      if ((index !== 0 && index !== 1) || !byCode.has(code)) return;
      state.codes[index] = code;
      recalculate();
    }
    function press(key) {
      const i = state.active;
      state.amounts[i] = appendKey(state.amounts[i], key);
      recalculate();
    }
    recalculate();
    return { state, selectField, selectCurrency, press };
  }

  const api = { currencies, byCode, convert, filterCurrencies, appendKey, createConverter };
  if (typeof module !== 'undefined') module.exports = api;
  else global.converter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
