import {CURRENCIES, DEMO, optionalNumber} from './model.js';
const BASE = 'https://api.coingecko.com/api/v3';

export class RequestError extends Error {
  constructor(message, status = 0, retryAt = 0) {
    super(message); this.status = status; this.retryAt = retryAt;
  }
}
let limitedUntil = 0;
async function request(path, params, signal) {
  if (Date.now() < limitedUntil) throw new RequestError('CoinGecko ограничил число запросов. Повторим после паузы.',429,limitedUntil);
  const url = new URL(BASE+path);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
  let response;
  try { response = await fetch(url, {signal, headers:{Accept:'application/json'}}); }
  catch(e) { if(e.name === 'AbortError') throw e; throw new RequestError('Нет ответа от CoinGecko. Проверьте сеть или откройте учебные данные.'); }
  if (response.status === 429) {
    const after = response.headers.get('Retry-After');
    const delay = after && Number.isFinite(Number(after)) ? Number(after)*1000 : Date.parse(after ?? '')-Date.now();
    limitedUntil = Date.now()+Math.max(45_000, Number.isFinite(delay) ? delay : 60_000);
    throw new RequestError('CoinGecko ограничил число запросов. Повторим после паузы.',429,limitedUntil);
  }
  if (!response.ok) throw new RequestError(`CoinGecko вернул ошибку HTTP ${response.status}. Попробуйте позже.`,response.status);
  try { return await response.json(); } catch { throw new RequestError('CoinGecko вернул данные в неожиданном формате.'); }
}

const demoCoins = [
  {id:'bitcoin',symbol:'BTC',name:'Bitcoin',rank:1,price:65000,change:1.75,cap:1280000000000},
  {id:'ethereum',symbol:'ETH',name:'Ethereum',rank:2,price:3200,change:-0.8,cap:390000000000},
  {id:'solana',symbol:'SOL',name:'Solana',rank:3,price:145,change:5.2,cap:63000000000},
];
export async function markets() {
  if (DEMO) return demoCoins;
  const data = await request('/coins/markets',{
    vs_currency:'usd',order:'market_cap_desc',per_page:100,page:1,sparkline:false,price_change_percentage:'24h'
  }, AbortSignal.timeout(12000));
  if (!Array.isArray(data)) throw new RequestError('Не удалось получить таблицу рынка.');
  return data.filter(c => c && typeof c.id === 'string' && typeof c.name === 'string').map(c => ({
    id:c.id, name:c.name, symbol:String(c.symbol ?? '').toUpperCase(), rank:optionalNumber(c.market_cap_rank),
    price:optionalNumber(c.current_price), change:optionalNumber(c.price_change_percentage_24h), cap:optionalNumber(c.market_cap),
  }));
}

export async function quotes(ids, signal) {
  const names = [...new Set(ids)];
  if (!names.length) return Object.create(null);
  if (DEMO) return Object.fromEntries(demoCoins.filter(c => names.includes(c.id)).map(c => [
    c.id, {usd:c.price, eur:c.price*0.92, btc:c.price/65000},
  ]));
  const result = await request('/simple/price',{
    ids:names.join(','),vs_currencies:'usd,eur,btc'
  }, signal ?? AbortSignal.timeout(12000));
  return Object.fromEntries(names.map(id => [id, {
    usd:optionalNumber(result?.[id]?.usd),eur:optionalNumber(result?.[id]?.eur),btc:optionalNumber(result?.[id]?.btc),
  }]));
}

export async function history(id, period, currency, signal) {
  if (!CURRENCIES.includes(currency)) throw new RequestError('Эта валюта не поддерживается.');
  const vsCurrency = currency.toLowerCase();
  const range = typeof period === 'object' ? period : null;
  const now=Date.now(), upper=range ? Math.min(now, range.end-1) : now;
  if (DEMO) {
    const coin = demoCoins.find(c=>c.id===id);
    if (!coin) throw new RequestError('Этой монеты нет в учебных данных.',404);
    const hour = 3_600_000;
    const end = Math.floor(now/hour)*hour;
    const right=range ? upper : end, left=range ? range.start : end-period*24*hour;
    // Sample one synthetic history at different intervals, not one curve with new labels.
    const phase = demoCoins.indexOf(coin);
    return Array.from({length:25},(_,i) => {
      const instant=left+i*(right-left)/24;
      const age = Math.max(0, (end-instant)/(24*hour));
      const change = -0.18*age/(age+45) +
        0.06*(Math.cos(age/22+phase)-Math.cos(phase)) +
        0.025*(Math.sin(age*1.1+phase)-Math.sin(phase)) +
        0.008*(Math.sin(age*9+phase)-Math.sin(phase));
      const usd = coin.price*(1+change);
      const eurPerUsd = 0.92+0.025*Math.sin(age/15);
      const btcInUsd = 65000*(1-0.18*age/(age+45) +
        0.06*(Math.cos(age/22)-1)+0.025*Math.sin(age*1.1)+0.008*Math.sin(age*9));
      const value = vsCurrency==='eur' ? usd*eurPerUsd
        : vsCurrency==='btc' ? (id==='bitcoin' ? 1 : usd/btcInUsd) : usd;
      return [instant, value];
    });
  }
  const path='/coins/'+encodeURIComponent(id)+'/market_chart';
  const params=range ? {vs_currency:vsCurrency,from:Math.floor(range.start/1000),to:Math.ceil(upper/1000)}
    : {vs_currency:vsCurrency,days:period};
  const data = await request(path+(range?'/range':''),params,signal);
  if (!Array.isArray(data?.prices)) throw new RequestError('История цены отсутствует в ответе.');
  return data.prices.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])
    &&Math.abs(p[0])<=8.64e15&&Number.isFinite(p[1])&&p[1]>=0
    &&(!range||(p[0]>=range.start&&p[0]<=upper))).sort((a,b)=>a[0]-b[0]);
}
