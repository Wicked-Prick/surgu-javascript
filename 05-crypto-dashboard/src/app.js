import {markets, quotes, history} from './api.js';
import {STORAGE_KEY, CURRENCIES, DEMO, RANGES, SORT_FIELDS, createState, debounce, parseRoute, parsePortfolio, dateWindow, parseDateRange, rangeKey, selectedPeriod} from './model.js';
import {byId, render} from './view.js';

let storage;
try { storage=window.localStorage; } catch { storage={getItem:()=>null,setItem:()=>{throw new Error('Unavailable');}}; }
const state=createState(storage,location.hash);
let historyController, quoteController, retryTimer;
const ui=()=>render(state);
const setError=(target,key,error)=>{
  target[key]=error;
  if(error?.retryAt>Date.now()) {
    clearTimeout(retryTimer); retryTimer=setTimeout(ui,error.retryAt-Date.now()+30);
  }
  ui();
};
const validQuote=n=>Number.isFinite(n)&&n>=0;

function applyQuote(id, quote) {
  if(!quote) return;
  state.quotes[id]={
    USD:validQuote(quote.usd)?quote.usd:null,
    EUR:validQuote(quote.eur)?quote.eur:null,
    BTC:validQuote(quote.btc)?quote.btc:null,
  };
  if(validQuote(quote.usd)) state.prices[id]=quote.usd;
}

async function refreshMarket() {
  if(state.marketsLoading) return;
  state.marketsLoading=true;
  ui();
  try {
    state.coins=await markets();
    state.updatedAt=Date.now(); state.marketError=null;
    state.prices=Object.assign(Object.create(null),Object.fromEntries(state.coins.filter(c=>validQuote(c.price)).map(c=>[c.id,c.price])));
    const missing=state.portfolio.map(p=>p.coin).filter(id=>!Object.hasOwn(state.prices,id));
    if(state.route.page==='coin'&&!state.coin.quoteLoading) missing.push(state.route.id);
    if(missing.length) {
      try {
        for(const [id,q] of Object.entries(await quotes(missing))) applyQuote(id,q);
      } catch(error) { setError(state,'marketError',error); }
    }
  } catch(error) { setError(state,'marketError',error); }
  finally { state.marketsLoading=false; ui(); }
}

async function refreshHistory(force=false) {
  if(state.route.page!=='coin') return;
  historyController?.abort();
  const controller=historyController=new AbortController();
  const id=state.route.id, {currency,cache}=state.coin, period=selectedPeriod(state.coin);
  const key=rangeKey(id,period,currency), saved=cache[key];
  state.coin.historyError=null;
  state.coin.historyLoading=Boolean(period&&(force||!saved||Date.now()-saved.at>5*60_000));
  ui();
  if(!state.coin.historyLoading) return;
  const timeout=setTimeout(()=>controller.abort('timeout'),12000);
  try {
    const points=await history(id,period,currency,controller.signal);
    if(historyController===controller) cache[key]={at:Date.now(),points};
  } catch(error) {
    if(historyController===controller) {
      setError(state.coin,'historyError',controller.signal.reason==='timeout'
        ? new Error('CoinGecko не ответил вовремя. Попробуйте позже.') : error);
    }
  } finally {
    clearTimeout(timeout);
    if(historyController===controller){state.coin.historyLoading=false;ui();}
  }
}
async function refreshQuote() {
  if(state.route.page!=='coin') return;
  quoteController?.abort();
  const id=state.route.id, controller=quoteController=new AbortController();
  state.coin.quoteLoading=true; state.coin.quoteError=null; ui();
  try {
    const result=await quotes([id],AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
    if(quoteController===controller) applyQuote(id,result[id]);
  } catch(error) {
    if(quoteController===controller) setError(state.coin,'quoteError',error);
  } finally {
    if(quoteController===controller){state.coin.quoteLoading=false;ui();}
  }
}

function onRouteChange() {
  state.route=parseRoute(location.hash);
  if(state.route.page==='coin') {
    void refreshQuote(); void refreshHistory();
  } else {
    historyController?.abort(); historyController=null; state.coin.historyLoading=false;
    quoteController?.abort(); quoteController=null; state.coin.quoteLoading=false;
    ui();
  }
}

byId('search').addEventListener('input',debounce(e=>{state.filters.query=e.target.value;ui();}));
for(const field of ['min','max']) byId(field).addEventListener('input',e=>{state.filters[field]=e.target.value;ui();});
byId('market-table').addEventListener('click',e=>{
  const field=e.target.closest('button[data-sort]')?.dataset.sort;
  if(!SORT_FIELDS.includes(field)) return;
  state.sort={field,direction:state.sort.field===field?-state.sort.direction:1}; ui();
});
const dates=byId('date-range'), rangeHelp=byId('range-help'), rangeError=byId('range-error');
const from=dates.elements.from, to=dates.elements.to;
const clearRangeError=()=>{rangeError.hidden=true; rangeError.textContent='';};
const dateLimits=()=>{
  const window=dateWindow();
  from.min=to.min=window.min;
  from.max=to.max=window.max;
  if(!from.value) from.value=window.defaultFrom;
  if(!to.value) to.value=window.max;
};
dateLimits();
byId('range').addEventListener('change',e=>{
  const custom=e.target.value==='custom', days=Number(e.target.value);
  if(!custom&&!RANGES.includes(days)) return;
  state.coin.customMode=custom;
  if(!custom) state.coin.days=days;
  else dateLimits();
  dates.hidden=rangeHelp.hidden=!custom;
  clearRangeError();
  void refreshHistory();
});
dates.addEventListener('input',clearRangeError);
dates.addEventListener('submit',e=>{
  e.preventDefault();
  const {range,error}=parseDateRange(from.value,to.value);
  if(error){rangeError.textContent=error; rangeError.hidden=false; return;}
  clearRangeError();
  state.coin.customRange=range;
  void refreshHistory();
});
byId('amount').addEventListener('input',e=>{state.coin.amount=e.target.value;ui();});
byId('currency').addEventListener('change',e=>{
  if(CURRENCIES.includes(e.target.value)){state.coin.currency=e.target.value;void refreshHistory();}
});
byId('retry').addEventListener('click',()=>{
  if(state.route.page==='coin'&&state.coin.historyError) void refreshHistory(true);
  else if(state.route.page==='coin'&&state.coin.quoteError) void refreshQuote();
  else void refreshMarket();
});
byId('purchase').addEventListener('submit',e=>{
  e.preventDefault();
  const form=new FormData(e.target);
  const coin=state.coins.find(c=>c.id===form.get('coin'));
  const q=form.get('quantity'), p=form.get('price'), quantity=Number(q), price=Number(p);
  if(!coin||q===''||p===''||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(price)||price<0||!Number.isFinite(price*quantity)) {
    state.portfolioNotice='Выберите монету и введите положительное количество и неотрицательную цену.'; ui(); return;
  }
  let previous=state.portfolio, persisted=true;
  const key=DEMO?STORAGE_KEY+'-demo':STORAGE_KEY;
  try { const latest=storage.getItem(key); if(latest!==null) previous=parsePortfolio(latest); } catch { persisted=false; }
  state.portfolio=[...previous,{coin:coin.id,name:coin.name,quantity,price}];
  try { storage.setItem(key,JSON.stringify(state.portfolio)); } catch { persisted=false; }
  state.portfolioNotice=persisted?'Покупка добавлена.':'Покупка добавлена только на эту страницу: хранилище недоступно.';
  e.target.elements.quantity.value='';e.target.elements.price.value='';
  ui();
});
window.addEventListener('hashchange',onRouteChange);
const portfolioKey=DEMO?STORAGE_KEY+'-demo':STORAGE_KEY;
if(DEMO) {
  try{state.portfolio=parsePortfolio(storage.getItem(portfolioKey));}catch{state.portfolio=[];}
}
window.addEventListener('storage',e=>{
  if(e.storageArea!==storage||(e.key!==portfolioKey&&e.key!==null)) return;
  state.portfolio=parsePortfolio(e.newValue);
  state.portfolioNotice='Портфель синхронизирован с другой вкладкой.';
  ui();
});
ui();
void refreshMarket();
if(state.route.page==='coin') {void refreshQuote();void refreshHistory();}
window.setInterval(refreshMarket,45000);
