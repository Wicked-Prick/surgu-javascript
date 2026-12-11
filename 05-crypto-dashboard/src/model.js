export const STORAGE_KEY = 'surgu-js5-portfolio-v1';
export const RANGES = [1, 7, 30, 365];
const DAY = 86_400_000;
const dateOnly = time => new Date(time).toISOString().slice(0,10);

export function dateWindow(now=Date.now()) {
  const end = Math.floor(now/DAY)*DAY;
  return {min:dateOnly(end-364*DAY), defaultFrom:dateOnly(end-6*DAY), max:dateOnly(end)};
}

export function parseDateRange(from, to, now=Date.now()) {
  function parse(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const time = Date.parse(value+'T00:00:00Z');
    return Number.isFinite(time) && dateOnly(time)===value ? time : null;
  }
  const start = parse(from), last = parse(to), window = dateWindow(now);
  if (start===null || last===null) return {error:'Укажи обе даты.'};
  if (start>last) return {error:'Начальная дата должна быть не позже конечной.'};
  if (to>window.max) return {error:'Конечная дата не может быть в будущем.'};
  if (from<window.min) return {error:'Выбери даты за последние 365 дней.'};
  return {range:{start,end:last+DAY}};
}

export const rangeKey = (id, period, currency) => [
  id,currency,typeof period==='number' ? period : period ? period.start+'/'+period.end : 'custom'
].join(':');

export const selectedPeriod = info => info.customMode ? info.customRange : info.days;
export const CURRENCIES = ['USD', 'EUR', 'BTC'];
export const SORT_FIELDS = ['rank', 'name', 'price', 'change', 'cap'];
export const DEMO = new URLSearchParams(globalThis.location?.search).get('demo') === '1';

export function parseRoute(hash) {
  const [page, query] = hash.slice(1).split('?');
  if (page === 'portfolio') return {page};
  const id = new URLSearchParams(query).get('id');
  return page === 'coin' && id && /^[\w-]+$/.test(id) ? {page, id} : {page:'market'};
}

export function debounce(fn, ms = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export function optionalNumber(value) {
  if (value == null || !['number', 'string'].includes(typeof value) || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function visibleCoins(coins, filters, sort) {
  const name = filters.query.trim().toLowerCase();
  const min = optionalNumber(filters.min), max = optionalNumber(filters.max);
  if (min !== null && max !== null && min > max) return [];
  return coins.filter(c => {
    if (name && !c.name.toLowerCase().includes(name) && !c.symbol.toLowerCase().includes(name)) return false;
    return (min === null || (c.price != null && c.price >= min))
      && (max === null || (c.price != null && c.price <= max));
  }).sort((a,b) => {
    const x = a[sort.field], y = b[sort.field];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return sort.direction * (typeof x === 'string' ? x.localeCompare(y, 'ru') : x-y);
  });
}

export function parsePortfolio(raw) {
  try {
    const data = JSON.parse(raw ?? '[]');
    return Array.isArray(data) ? data.filter(row => row && typeof row.coin === 'string'
      && typeof row.name === 'string' && Number.isFinite(row.quantity) && row.quantity > 0
      && Number.isFinite(row.price) && row.price >= 0 && Number.isFinite(row.quantity * row.price)) : [];
  } catch { return []; }
}

export function portfolioTotals(transactions, prices) {
  let invested = 0, current = 0, hasUnknown = false;
  const rows = transactions.map(row => {
    const cost = row.quantity * row.price;
    const live = Object.hasOwn(prices, row.coin) ? multiplyQuote(prices[row.coin], row.quantity) : null;
    invested += cost;
    if (live == null) hasUnknown = true;
    else current += live;
    return {...row, cost, live, pnl: live == null ? null : live-cost};
  });
  const totalOverflow = !Number.isFinite(invested) || !Number.isFinite(current);
  return {rows, invested:Number.isFinite(invested) ? invested : null,
    current:hasUnknown || totalOverflow ? null : current,
    pnl:hasUnknown || totalOverflow ? null : current-invested, hasUnknown, totalOverflow};
}

export function multiplyQuote(unitPrice, amount) {
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(amount) || amount < 0) return null;
  const value = unitPrice * amount;
  return Number.isFinite(value) ? value : null;
}

export function positionSeries(points, amount) {
  if (!points?.length || !Number.isFinite(amount) || amount < 0) return null;
  const series = points.map(([t, price]) => [t, multiplyQuote(price, amount)]);
  return series.every(([,value]) => value !== null) ? series : null;
}

export function createState(storage, hash) {
  let saved;
  try { saved = storage.getItem(STORAGE_KEY); } catch { saved = null; }
  return {
    route:parseRoute(hash), filters:{query:'', min:'', max:''}, sort:{field:'rank',direction:1},
    coins:[], prices:Object.create(null), quotes:Object.create(null), portfolio:parsePortfolio(saved), updatedAt:null,
    marketsLoading:false, marketError:null, portfolioNotice:'',
    coin:{days:7, customMode:false, customRange:null, amount:'1', currency:'USD', cache:Object.create(null), historyLoading:false, historyError:null, quoteLoading:false, quoteError:null},
  };
}
