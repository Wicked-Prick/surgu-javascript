import { markets, quotes, history } from './api.js';
import {
  STORAGE_KEY, CURRENCIES, DEMO, RANGES, SORT_FIELDS,
  createState, debounce, parseRoute, parsePortfolio, dateWindow, parseDateRange,
  rangeKey, selectedPeriod,
} from './model.js';
import { byId, render } from './view.js';

const validQuote = n => Number.isFinite(n) && n >= 0;

export class CryptoDashboard {
  #state;
  #storage;
  #api;
  #view;
  #historyController;
  #quoteController;
  #retryTimer;
  #started = false;

  constructor({ api = { markets, quotes, history }, view = { byId, render } } = {}) {
    this.#api = api;
    this.#view = view;
    try {
      this.#storage = window.localStorage;
    } catch {
      this.#storage = {
        getItem: () => null,
        setItem: () => { throw new Error('Unavailable'); },
      };
    }
    this.#state = createState(this.#storage, location.hash);
  }

  get #portfolioKey() {
    return DEMO ? STORAGE_KEY + '-demo' : STORAGE_KEY;
  }

  start() {
    if (this.#started) return;
    this.#started = true;
    if (DEMO) {
      try {
        this.#state.portfolio = parsePortfolio(this.#storage.getItem(this.#portfolioKey));
      } catch {
        this.#state.portfolio = [];
      }
    }
    this.#bindEvents();
    this.#render();
    void this.#refreshMarket();
    if (this.#state.route.page === 'coin') {
      void this.#refreshQuote();
      void this.#refreshHistory();
    }
    window.setInterval(() => void this.#refreshMarket(), 45_000);
  }

  #render() {
    this.#view.render(this.#state);
  }

  #setError(target, key, error) {
    target[key] = error;
    if (error?.retryAt > Date.now()) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = setTimeout(() => this.#render(), error.retryAt - Date.now() + 30);
    }
    this.#render();
  }

  #applyQuote(id, quote) {
    if (!quote) return;
    const { quotes, prices } = this.#state;
    quotes[id] = {
      USD: validQuote(quote.usd) ? quote.usd : null,
      EUR: validQuote(quote.eur) ? quote.eur : null,
      BTC: validQuote(quote.btc) ? quote.btc : null,
    };
    if (validQuote(quote.usd)) prices[id] = quote.usd;
  }

  async #refreshMarket() {
    const state = this.#state;
    if (state.marketsLoading) return;
    state.marketsLoading = true;
    this.#render();
    try {
      state.coins = await this.#api.markets();
      state.updatedAt = Date.now();
      state.marketError = null;
      state.prices = Object.assign(Object.create(null), Object.fromEntries(
        state.coins.filter(c => validQuote(c.price)).map(c => [c.id, c.price]),
      ));
      const missing = state.portfolio.map(p => p.coin).filter(id => !Object.hasOwn(state.prices, id));
      if (state.route.page === 'coin' && !state.coin.quoteLoading) missing.push(state.route.id);
      if (missing.length) {
        try {
          for (const [id, quote] of Object.entries(await this.#api.quotes(missing))) this.#applyQuote(id, quote);
        } catch (error) {
          this.#setError(state, 'marketError', error);
        }
      }
    } catch (error) {
      this.#setError(state, 'marketError', error);
    } finally {
      state.marketsLoading = false;
      this.#render();
    }
  }

  async #refreshHistory(force = false) {
    const { route, coin } = this.#state;
    if (route.page !== 'coin') return;
    this.#historyController?.abort();
    const controller = this.#historyController = new AbortController();
    const { id } = route;
    const { currency, cache } = coin;
    const period = selectedPeriod(coin);
    const key = rangeKey(id, period, currency);
    const saved = cache[key];
    coin.historyError = null;
    coin.historyLoading = Boolean(period && (force || !saved || Date.now() - saved.at > 5 * 60_000));
    this.#render();
    if (!coin.historyLoading) return;
    const timeout = setTimeout(() => controller.abort('timeout'), 12000);
    try {
      const points = await this.#api.history(id, period, currency, controller.signal);
      if (this.#historyController === controller) cache[key] = { at: Date.now(), points };
    } catch (error) {
      if (this.#historyController === controller) {
        this.#setError(coin, 'historyError', controller.signal.reason === 'timeout'
          ? new Error('CoinGecko не ответил вовремя. Попробуйте позже.') : error);
      }
    } finally {
      clearTimeout(timeout);
      if (this.#historyController === controller) {
        coin.historyLoading = false;
        this.#render();
      }
    }
  }

  async #refreshQuote() {
    const { route, coin } = this.#state;
    if (route.page !== 'coin') return;
    this.#quoteController?.abort();
    const { id } = route;
    const controller = this.#quoteController = new AbortController();
    coin.quoteLoading = true;
    coin.quoteError = null;
    this.#render();
    try {
      const result = await this.#api.quotes([id], AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
      if (this.#quoteController === controller) this.#applyQuote(id, result[id]);
    } catch (error) {
      if (this.#quoteController === controller) this.#setError(coin, 'quoteError', error);
    } finally {
      if (this.#quoteController === controller) {
        coin.quoteLoading = false;
        this.#render();
      }
    }
  }

  #onRouteChange() {
    const state = this.#state;
    state.route = parseRoute(location.hash);
    if (state.route.page === 'coin') {
      void this.#refreshQuote();
      void this.#refreshHistory();
      return;
    }
    this.#historyController?.abort();
    this.#historyController = null;
    state.coin.historyLoading = false;
    this.#quoteController?.abort();
    this.#quoteController = null;
    state.coin.quoteLoading = false;
    this.#render();
  }

  #retry() {
    const { route, coin } = this.#state;
    if (route.page === 'coin' && coin.historyError) void this.#refreshHistory(true);
    else if (route.page === 'coin' && coin.quoteError) void this.#refreshQuote();
    else void this.#refreshMarket();
  }

  #onPurchase(formElement) {
    const state = this.#state;
    const form = new FormData(formElement);
    const coin = state.coins.find(c => c.id === form.get('coin'));
    const q = form.get('quantity'), p = form.get('price');
    const quantity = Number(q), price = Number(p);
    if (!coin || q === '' || p === '' || !Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(price) || price < 0 || !Number.isFinite(price * quantity)) {
      state.portfolioNotice = 'Выберите монету и введите положительное количество и неотрицательную цену.';
      this.#render();
      return;
    }
    let previous = state.portfolio, persisted = true;
    try {
      const latest = this.#storage.getItem(this.#portfolioKey);
      if (latest !== null) previous = parsePortfolio(latest);
    } catch { persisted = false; }
    state.portfolio = [...previous, { coin: coin.id, name: coin.name, quantity, price }];
    try {
      this.#storage.setItem(this.#portfolioKey, JSON.stringify(state.portfolio));
    } catch { persisted = false; }
    state.portfolioNotice = persisted ? 'Покупка добавлена.'
      : 'Покупка добавлена только на эту страницу: хранилище недоступно.';
    formElement.elements.quantity.value = '';
    formElement.elements.price.value = '';
    this.#render();
  }

  #bindDates() {
    const get = this.#view.byId;
    const coin = this.#state.coin;
    const dates = get('date-range'), rangeHelp = get('range-help'), rangeError = get('range-error');
    const { from, to } = dates.elements;
    const clearError = () => {
      rangeError.hidden = true;
      rangeError.textContent = '';
    };
    const setLimits = () => {
      const bounds = dateWindow();
      from.min = to.min = bounds.min;
      from.max = to.max = bounds.max;
      if (!from.value) from.value = bounds.defaultFrom;
      if (!to.value) to.value = bounds.max;
    };
    setLimits();
    get('range').addEventListener('change', e => {
      const custom = e.target.value === 'custom', days = Number(e.target.value);
      if (!custom && !RANGES.includes(days)) return;
      coin.customMode = custom;
      if (custom) setLimits();
      else coin.days = days;
      dates.hidden = rangeHelp.hidden = !custom;
      clearError();
      void this.#refreshHistory();
    });
    dates.addEventListener('input', clearError);
    dates.addEventListener('submit', e => {
      e.preventDefault();
      const { range, error } = parseDateRange(from.value, to.value);
      if (error) {
        rangeError.textContent = error;
        rangeError.hidden = false;
        return;
      }
      clearError();
      coin.customRange = range;
      void this.#refreshHistory();
    });
  }

  #bindEvents() {
    const get = this.#view.byId;
    const state = this.#state;
    get('search').addEventListener('input', debounce(e => {
      state.filters.query = e.target.value;
      this.#render();
    }));
    for (const field of ['min', 'max']) get(field).addEventListener('input', e => {
      state.filters[field] = e.target.value;
      this.#render();
    });
    get('market-table').addEventListener('click', e => {
      const field = e.target.closest('button[data-sort]')?.dataset.sort;
      if (!SORT_FIELDS.includes(field)) return;
      state.sort = { field, direction: state.sort.field === field ? -state.sort.direction : 1 };
      this.#render();
    });
    this.#bindDates();
    get('amount').addEventListener('input', e => {
      state.coin.amount = e.target.value;
      this.#render();
    });
    get('currency').addEventListener('change', e => {
      if (!CURRENCIES.includes(e.target.value)) return;
      state.coin.currency = e.target.value;
      void this.#refreshHistory();
    });
    get('retry').addEventListener('click', () => this.#retry());
    get('purchase').addEventListener('submit', e => {
      e.preventDefault();
      this.#onPurchase(e.currentTarget);
    });
    window.addEventListener('hashchange', () => this.#onRouteChange());
    window.addEventListener('storage', e => {
      if (e.storageArea !== this.#storage || (e.key !== this.#portfolioKey && e.key !== null)) return;
      state.portfolio = parsePortfolio(e.newValue);
      state.portfolioNotice = 'Портфель синхронизирован с другой вкладкой.';
      this.#render();
    });
  }
}
