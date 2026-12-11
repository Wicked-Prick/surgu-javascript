import {DEMO, multiplyQuote, optionalNumber, portfolioTotals, positionSeries, visibleCoins, rangeKey, selectedPeriod} from './model.js';
export const byId = id => document.getElementById(id);
const small = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:8});
const date = new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'UTC'});
const usdFormatter = new Intl.NumberFormat('ru-RU',{style:'currency',currency:'USD',maximumFractionDigits:8});
const units = new Map([
  ['USD',usdFormatter],['EUR',new Intl.NumberFormat('ru-RU',{style:'currency',currency:'EUR',maximumFractionDigits:8})]
]);
function funds(n, unit = 'USD') {
  if (!Number.isFinite(n)) return '—';
  return units.get(unit)?.format(n) ?? small.format(n)+' '+unit;
}
function cell(value) {
  const td = document.createElement('td');
  if (value != null) td.textContent = value;
  return td;
}
function shade(el, n) {
  el.classList.toggle('positive', Number.isFinite(n) && n > 0);
  el.classList.toggle('negative', Number.isFinite(n) && n < 0);
}
function row(cells) {
  const tr = document.createElement('tr');
  tr.append(...cells); return tr;
}
function rowsIn(box, rows, position = box.parentElement.parentElement) {
  const focused = document.activeElement;
  const href = box.contains(focused) ? focused.getAttribute('href') : null;
  const top = position.scrollTop, left = position.scrollLeft;
  box.replaceChildren(...rows);
  position.scrollTop = top; position.scrollLeft = left;
  if (href) [...box.querySelectorAll('a[href]')].find(el => el.getAttribute('href') === href)?.focus({preventScroll:true});
}

let marketVersion, chart, chartKey, chartData, optionsKey;
function renderMarket(state) {
  const visible = visibleCoins(state.coins,state.filters,state.sort);
  const min = optionalNumber(state.filters.min), max = optionalNumber(state.filters.max);
  byId('market-note').textContent = min !== null && max !== null && min > max
    ? 'Минимальная цена должна быть не выше максимальной.'
    : visible.length ? `Найдено: ${visible.length} из ${state.coins.length}.`
    : state.marketsLoading && !state.coins.length ? 'Получаем данные…'
    : state.coins.length ? 'Подходящих монет нет.' : 'Таблица пока пуста.';
  for (const button of document.querySelectorAll('[data-sort]')) {
    if (button.dataset.sort === state.sort.field) button.parentElement.setAttribute('aria-sort',state.sort.direction===1?'ascending':'descending');
    else button.parentElement.removeAttribute('aria-sort');
  }
  const version = JSON.stringify(visible);
  if(version===marketVersion) return;
  marketVersion=version;
  rowsIn(byId('market-rows'),visible.map(c=>{
    const a=document.createElement('a');
    a.href='#coin?id='+encodeURIComponent(c.id);
    a.textContent=c.symbol ? c.name+' ('+c.symbol+')' : c.name;
    const name=cell(); name.append(a);
    const change=cell(c.change == null ? null : small.format(c.change)+'%');
    shade(change,c.change);
    return row([cell(c.rank), name, cell(c.price == null ? null : funds(c.price)), change, cell(c.cap == null ? null : funds(c.cap))]);
  }));
}

function drawChart(periodKey, currency, amount, prices, series) {
  const canvas=byId('chart');
  const label='Стоимость '+small.format(amount ?? 0)+' монет в '+currency;
  canvas.setAttribute('aria-label',label);
  canvas.hidden=!series?.length || !globalThis.Chart;
  if(canvas.hidden) {
    chart?.destroy(); chart=null; chartKey=null; chartData=null;
    return;
  }
  const key=periodKey+':'+amount;
  if(key===chartKey && prices===chartData) return;
  const labels=series.map(([t])=>date.format(t)), data=series.map(([,value])=>value);
  if(chart) {
    chart.data.labels=labels;
    chart.data.datasets[0].data=data;
    chart.data.datasets[0].label=label;
    chart.options.scales.y.title.text=currency;
    chart.update('none');
  } else {
    chart=new globalThis.Chart(canvas,{
      type:'line',
      data:{labels,datasets:[{label,data,pointRadius:0,borderColor:'#92c6ff',borderWidth:2}]},
      options:{
        animation:false,maintainAspectRatio:false,
        plugins:{legend:{display:false}},
        scales:{x:{ticks:{maxTicksLimit:5,color:'#aebbd0'}},y:{title:{display:true,text:currency,color:'#aebbd0'},ticks:{color:'#aebbd0'}}}
      }
    });
  }
  chartKey=key; chartData=prices;
}

function renderCoin(state) {
  const {id}=state.route, coin=state.coins.find(c=>c.id===id);
  const info=state.coin, period=selectedPeriod(info), key=rangeKey(id,period,info.currency);
  const data=info.cache[key]?.points;
  const quotes=state.quotes[id];
  const usd=quotes?.USD ?? coin?.price ?? state.prices[id];
  const price=info.currency==='USD' ? usd : quotes?.[info.currency];
  const amount=optionalNumber(info.amount), valid=amount!==null&&amount>=0;
  const converted=multiplyQuote(price,amount);
  const historical=valid ? positionSeries(data,amount) : null;
  byId('coin-title').textContent=coin?.name ?? id;
  byId('coin-quote').textContent=Number.isFinite(usd)?'Текущая цена одной монеты: '+funds(usd):'Текущая цена одной монеты недоступна.';
  byId('range').value=info.customMode?'custom':String(info.days);
  byId('currency').value=info.currency;
  byId('amount').setAttribute('aria-invalid',String(!valid));
  byId('chart-note').textContent=!valid?'Введите неотрицательное количество монет.'
    : !globalThis.Chart?'Не удалось подключить график. Проверьте комплект проекта.'
    : data?.length && !historical?'Слишком большое количество для отображения графика.'
    : info.historyLoading?'Загружаем историю в '+info.currency+'…'
    : !period?'Выбери даты и нажми «Применить».'
    : data?.length ? '' : 'История цены в '+info.currency+' пока недоступна.';
  drawChart(key,info.currency,amount,data,historical);
  byId('conversion').textContent=!valid?'Введите неотрицательное количество.'
    : converted!==null ? 'Стоимость сейчас: '+funds(converted,info.currency)
    : Number.isFinite(price)?'Количество слишком велико для расчёта.'
    : info.quoteLoading?'Загружаем текущую котировку…'
    : 'Текущая котировка в '+info.currency+' недоступна.';
}
function renderPortfolio(state) {
  const select=byId('holding-coin');
  const version=JSON.stringify(state.coins.map(({id,name})=>[id,name]));
  if(version!==optionsKey) {
    const current=select.value;
    select.replaceChildren(...state.coins.map(c=>{
      const option=document.createElement('option');
      option.value=c.id; option.textContent=c.name; return option;
    }));
    if(state.coins.some(c=>c.id===current)) select.value=current;
    optionsKey=version;
  }
  byId('purchase').querySelector('button').disabled=state.coins.length===0;
  byId('purchase-note').textContent=state.portfolioNotice;
  const totals=portfolioTotals(state.portfolio,state.prices);
  byId('invested').textContent=funds(totals.invested);
  byId('current').textContent=funds(totals.current);
  const pnl=byId('pnl');
  pnl.textContent=funds(totals.pnl);
  shade(pnl,totals.pnl);
  byId('portfolio-note').textContent=totals.hasUnknown?'Не для всех позиций можно рассчитать стоимость. Общий итог не рассчитан.'
    : totals.totalOverflow?'Общая стоимость выходит за пределы числового расчёта.'
    : totals.rows.length?'':'Пока нет покупок.';
  rowsIn(byId('portfolio-rows'),totals.rows.map(p=>{
    const pnlCell=cell(funds(p.pnl)); shade(pnlCell,p.pnl);
    return row([cell(p.name),cell(small.format(p.quantity)),cell(funds(p.price)),cell(funds(p.live)),pnlCell]);
  }));
}

export function render(state) {
  const page=state.route.page;
  byId('market').hidden=page!=='market'; byId('detail').hidden=page!=='coin';
  byId('portfolio').hidden=page!=='portfolio';
  if(page==='portfolio') byId('portfolio-link').setAttribute('aria-current','page');
  else byId('portfolio-link').removeAttribute('aria-current');
  if(page==='market') byId('market-link').setAttribute('aria-current','page');
  else byId('market-link').removeAttribute('aria-current');
  byId('spinner').hidden=!state.marketsLoading && !(page==='coin'&&(state.coin.historyLoading||state.coin.quoteLoading));
  const updated=state.updatedAt==null?'Данные рынка пока отсутствуют.':`Рынок обновлён: ${date.format(state.updatedAt)}.`;
  byId('status-text').textContent=(DEMO?'Учебные данные · ':'CoinGecko · ')+(state.marketsLoading?'Обновляем рынок…':updated);
  const err=(page==='coin'&&(state.coin.historyError||state.coin.quoteError))||state.marketError;
  byId('error').hidden=!err;
  byId('error-text').textContent=err?.message ?? '';
  byId('retry').disabled=(err?.retryAt ?? 0)>Date.now();
  if(page==='market') renderMarket(state);
  if(page==='coin') renderCoin(state);
  if(page==='portfolio') renderPortfolio(state);
}
