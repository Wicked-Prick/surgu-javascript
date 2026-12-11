import {markets, quotes, history} from './api.js';
import {STORAGE_KEY, DEMO, RANGES, SORT_FIELDS, createState, debounce, parseRoute, parsePortfolio} from './model.js';
import {byId, render} from './view.js';

let storage;
try { storage=window.localStorage; } catch { storage={getItem:()=>null,setItem:()=>{throw new Error('Unavailable');}}; }
const state=createState(storage,location.hash);
let historyController, retryTimer;
const ui=()=>render(state);
const setError=(target,key,error)=>{
  target[key]=error;
  if(error?.retryAt>Date.now()) {
    clearTimeout(retryTimer); retryTimer=setTimeout(ui,error.retryAt-Date.now()+30);
  }
  ui();
};
const cacheKey=(id,days)=>id+':'+days;
const validQuote=n=>Number.isFinite(n)&&n>=0;

function applyQuote(id, quote) {
  if(validQuote(quote?.usd)) state.prices[id]=quote.usd;
  if(state.route.page==='coin'&&state.route.id===id&&quote?.usd>0) {
    state.coin.rates={
      USD:1,
      EUR:validQuote(quote.eur)?quote.eur/quote.usd:null,
      BTC:validQuote(quote.btc)?quote.btc/quote.usd:null,
    };
  }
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
    if(state.route.page==='coin') missing.push(state.route.id);
    if(missing.length) {
      try {
        for(const [id,q] of Object.entries(await quotes(missing))) applyQuote(id,q);
      } catch(error) { setError(state,'marketError',error); }
    }
  } catch(error) { setError(state,'marketError',error); }
  finally { state.marketsLoading=false; ui(); }
}

async function refreshCoin({force=false, refreshQuote=true}={}) {
  if(state.route.page!=='coin') return;
  historyController?.abort();
  const controller=historyController=new AbortController();
  const timeout=setTimeout(()=>controller.abort('timeout'),12000);
  const id=state.route.id, key=cacheKey(id,state.coin.days), days=state.coin.days;
  const saved=state.coin.cache[key];
  state.coin.historyLoading=force||!saved||Date.now()-saved.at>5*60_000;
  state.coin.error=null; ui();
  const pointsTask=state.coin.historyLoading ? history(id,days,controller.signal) : Promise.resolve(null);
  const quoteTask=refreshQuote ? quotes([id],controller.signal) : Promise.resolve(null);
  const [points,price]=await Promise.allSettled([pointsTask,quoteTask]);
  clearTimeout(timeout);
  if(historyController!==controller||state.route.id!==id) return;
  state.coin.historyLoading=false;
  if(points.status==='fulfilled'&&points.value) state.coin.cache[key]={at:Date.now(),points:points.value};
  if(price.status==='fulfilled'&&price.value) applyQuote(id,price.value[id]);
  const failure=[points,price].find(result=>result.status==='rejected');
  if(controller.signal.reason==='timeout') setError(state.coin,'error',new Error('CoinGecko не ответил вовремя. Попробуйте позже.'));
  else if(failure&&!controller.signal.aborted) setError(state.coin,'error',failure.reason);
  else ui();
}

function onRouteChange() {
  const previous=state.route;
  state.route=parseRoute(location.hash);
  if(state.route.page==='coin') {
    if(previous.id!==state.route.id) state.coin.rates={USD:1};
    void refreshCoin();
  } else {
    historyController?.abort(); historyController=null; state.coin.historyLoading=false;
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
byId('range').addEventListener('change',e=>{
  const days=Number(e.target.value);
  if(RANGES.includes(days)){state.coin.days=days;void refreshCoin({refreshQuote:false});}
});
byId('amount').addEventListener('input',e=>{state.coin.amount=e.target.value;ui();});
byId('currency').addEventListener('change',e=>{state.coin.currency=e.target.value;ui();});
byId('retry').addEventListener('click',()=>state.route.page==='coin'&&state.coin.error
  ? void refreshCoin({force:true}) : void refreshMarket());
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
if(state.route.page==='coin') void refreshCoin();
window.setInterval(refreshMarket,45000);
