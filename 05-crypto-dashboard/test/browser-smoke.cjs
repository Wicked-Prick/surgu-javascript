const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const {spawn}=require('node:child_process');

(async()=>{
  const base='http://127.0.0.1:8125';
  const server=spawn('python',['-m','http.server','8125','--bind','127.0.0.1'],{stdio:'ignore'});
  let browser;
  try {
    for(let i=0;i<30;i++) {
      if((await fetch(base).catch(()=>null))?.ok) break;
      await new Promise(r=>setTimeout(r,100));
    }
    const executablePath=process.env.CHROMIUM || undefined;
    browser=await chromium.launch({executablePath});
    const context=await browser.newContext({timezoneId:'UTC'});
    const page=await context.newPage();
    const pageErrors=[];
    page.on('pageerror',err=>pageErrors.push(err.message));
    await page.goto(base+'/?demo=1#market');
    await page.getByRole('link',{name:'Bitcoin (BTC)'}).waitFor();
    assert.equal(await page.locator('#market-rows tr').count(),3);
    await page.locator('#search').fill('sol');
    await page.getByRole('link',{name:'Solana (SOL)'}).waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('#market-rows tr').length===1);
    await page.locator('#search').fill('');
    await page.getByRole('link',{name:'Bitcoin (BTC)'}).click();
    await page.waitForFunction(()=>Chart.getChart('chart')?.data.datasets[0].data.length===25);
    const series = await page.evaluate(()=>Chart.getChart('chart').data.datasets[0].data);
    for (const days of ['1','30','365','7']) {
      const previousLabel = await page.evaluate(()=>Chart.getChart('chart').data.labels[0]);
      await page.locator('#range').selectOption(days);
      await page.waitForFunction(label=>{
        const current = Chart.getChart('chart');
        return current && current.data.labels[0] !== label && !document.getElementById('chart-note').textContent;
      }, previousLabel);
      const points = await page.evaluate(()=>Chart.getChart('chart').data.datasets[0].data);
      assert.equal(points.length, 25);
      assert.equal(points.at(-1), 65000);
      if (days === '7') assert.deepEqual(points, series, 'Returning to a range should restore its series');
      else assert.notDeepEqual(points, series, 'Switching ranges should change prices, not just dates');
    }
    const points = tab => tab.evaluate(()=>Chart.getChart('chart')?.data.datasets[0].data);
    const chartHas = (tab, currency, end) => tab.waitForFunction(([currency,end])=>{
      const c=Chart.getChart('chart');
      return c?.options.scales.y.title.text===currency && Math.abs(c.data.datasets[0].data.at(-1)-end)<1e-8;
    },[currency,end]);
    await page.locator('#currency').selectOption('EUR');
    await chartHas(page,'EUR',59800);
    assert.notEqual((await points(page))[0] / series[0],.92,'currency uses native history, not a constant FX conversion');
    assert.match(await page.locator('#conversion').textContent(),/59.*€/);
    await page.locator('#amount').fill('2');
    await chartHas(page,'EUR',119600);
    assert.match(await page.locator('#conversion').textContent(),/119.*€/);
    await page.locator('#amount').fill('0.25');
    await chartHas(page,'EUR',14950);
    await page.locator('#currency').selectOption('BTC');
    await chartHas(page,'BTC',0.25);
    assert.ok((await points(page)).every(x=>x===0.25));
    assert.match(await page.locator('#conversion').textContent(),/0,25 BTC/);
    await page.locator('#amount').fill('0');
    await chartHas(page,'BTC',0);
    assert.ok((await points(page)).every(x=>x===0));
    for(const bad of ['', '-1']) {
      await page.locator('#amount').fill(bad);
      assert.equal(await page.locator('#chart').isHidden(),true);
      assert.match(await page.locator('#conversion').textContent(),/неотрицательное/);
    }
    await page.locator('#currency').selectOption('USD');
    await page.locator('#amount').fill('1e308');
    await page.waitForFunction(()=>document.getElementById('chart-note').textContent.includes('Слишком большое'));
    assert.equal(await page.locator('#chart').isHidden(),true);
    await page.locator('#amount').fill('1');
    await chartHas(page,'USD',65000);
    assert.deepEqual(await points(page),series);
    for (const [currency,value] of [['USD',65000],['EUR',59800],['BTC',1]]) {
      await page.locator('#currency').selectOption(currency);
      await chartHas(page,currency,value);
      for(const days of ['1','30','365','7']) {
        const previousLabel=await page.evaluate(()=>Chart.getChart('chart').data.labels[0]);
        await page.locator('#range').selectOption(days);
        await page.waitForFunction(label=>Chart.getChart('chart')?.data.labels[0]!==label && !!Chart.getChart('chart'),previousLabel);
        await chartHas(page,currency,value);
      }
    }

    await page.locator('#range').selectOption('custom');
    assert.equal(await page.locator('#chart').isHidden(),true);
    const day = offset => new Date(Date.now()+offset*86_400_000).toISOString().slice(0,10);
    const chooseDates = async(tab,from,to)=>{
      const form=tab.locator('#date-range');
      await form.locator('[name=from]').fill(from);
      await form.locator('[name=to]').fill(to);
      await form.getByRole('button',{name:'Применить'}).click();
    };
    for(const [from,to] of [[day(-1),day(-5)],[day(-5),day(1)],['',day(-2)],[day(-365),day(-2)]]) {
      await chooseDates(page,from,to);
      assert.equal(await page.locator('#range-error').isVisible(),true);
      assert.equal(await page.locator('#chart').isHidden(),true);
    }
    await chooseDates(page,day(-22),day(-20));
    await chartHas(page,'BTC',1);
    const customLabels=await page.evaluate(()=>Chart.getChart('chart').data.labels);
    assert.equal(customLabels.length,25);
    for(const [actual,expected] of [[customLabels[0],day(-22)],[customLabels.at(-1),day(-20)]]) {
      const [y,m,d]=expected.split('-');
      assert.ok(actual.startsWith(d+'.'+m+'.'+y),actual);
    }
    await page.locator('#currency').selectOption('USD');
    await page.waitForFunction(()=>Chart.getChart('chart')?.options.scales.y.title.text==='USD');
    const customUSD=await points(page);
    await page.locator('#amount').fill('2');
    assert.deepEqual(await points(page),customUSD.map(n=>n*2));
    await chooseDates(page,day(-10),day(-10));
    assert.equal(await page.locator('#chart').isVisible(),true);
    await page.locator('#range').selectOption('7');
    await chartHas(page,'USD',130000);
    assert.equal(await page.locator('#date-range').isHidden(),true);

    await page.goBack();
    await page.getByRole('link',{name:'Bitcoin (BTC)'}).waitFor();
    await page.locator('#portfolio-link').click();
    await page.locator('#holding-coin').selectOption('bitcoin');
    const mirror=await context.newPage();
    await mirror.goto(base+'/?demo=1#portfolio');
    for(const bad of ['0','-1','']) {
      await page.locator('[name=quantity]').fill(bad);
      await page.locator('[name=price]').fill('60000');
      await page.getByRole('button',{name:'Добавить покупку'}).click();
      assert.equal(await page.locator('#portfolio-rows tr').count(),0);
    }
    await page.locator('[name=quantity]').fill('2');
    await page.locator('[name=price]').fill('60000');
    await page.getByRole('button',{name:'Добавить покупку'}).click();
    for(const tab of [page,mirror]) {
      await tab.locator('#portfolio-rows tr').waitFor();
      assert.match(await tab.locator('#pnl').textContent(),/10\s?000/);
    }
    await mirror.reload();
    await mirror.locator('#portfolio-rows tr').waitFor();
    assert.equal(await mirror.locator('#portfolio-rows tr').count(),1);
    await page.locator('[name=quantity]').fill('0.25');
    await page.locator('[name=price]').fill('70000');
    await page.getByRole('button',{name:'Добавить покупку'}).click();
    await mirror.waitForFunction(()=>document.querySelectorAll('#portfolio-rows tr').length===2);
    assert.match(await mirror.locator('#pnl').textContent(),/8\s750/);
    const realPortfolio=await context.newPage();
    await realPortfolio.route('https://api.coingecko.com/**',r=>r.fulfill({json:[]}));
    await realPortfolio.goto(base+'/#portfolio');
    assert.equal(await realPortfolio.locator('#portfolio-rows tr').count(),0,'demo portfolio is isolated');
    assert.deepEqual(pageErrors,[]);
    const apiPage=await browser.newPage();
    const longSet=Array.from({length:100},(_,i)=>({
      id:'test-'+i,symbol:'t', name:i===0?'<b>literal text</b>':'Coin '+i,market_cap_rank:i+1,
      current_price:i+1,price_change_percentage_24h:i===0?null:i>50?1:-1,market_cap:100-i
    }));
    let calls=0;
    await apiPage.clock.install();
    await apiPage.route('https://api.coingecko.com/**',r=>++calls===1
      ? r.fulfill({json:longSet,headers:{'access-control-allow-origin':'*'}})
      : r.fulfill({status:429,headers:{'access-control-allow-origin':'*','retry-after':'90'},body:'{}'}));
    await apiPage.goto(base+'/#market');
    await apiPage.waitForFunction(()=>document.querySelectorAll('#market-rows tr').length===100);
    assert.equal(await apiPage.locator('#market-rows b').count(),0);
    assert.equal(await apiPage.locator('#market-rows td').nth(3).textContent(),'');
    for(const field of ['name','price','change','cap','rank']) {
      const header=apiPage.locator(`[data-sort=${field}]`);
      await header.click();
      assert.equal(await header.locator('..').getAttribute('aria-sort'),'ascending');
      await header.click();
      assert.equal(await header.locator('..').getAttribute('aria-sort'),'descending');
    }
    await apiPage.locator('#min').fill('26');
    await apiPage.locator('#max').fill('30');
    assert.equal(await apiPage.locator('#market-rows tr').count(),5);
    await apiPage.locator('#min').fill('31');
    assert.equal(await apiPage.locator('#market-rows tr').count(),0);
    assert.match(await apiPage.locator('#market-note').textContent(),/Минимальная/);
    await apiPage.locator('#min').clear();
    await apiPage.locator('#max').clear();
    assert.equal(await apiPage.locator('#market-rows tr').count(),100);
    assert.equal(calls,1,'local filters and sort do not send network requests');

    await apiPage.locator('#table-scroll').evaluate(el=>{el.scrollTop=500;});
    await apiPage.clock.fastForward(45_000);
    await apiPage.getByRole('alert').waitFor();
    assert.match(await apiPage.locator('#error-text').textContent(),/ограничил/);
    assert.equal(await apiPage.locator('#retry').isDisabled(),true);
    assert.equal(await apiPage.locator('#market-rows tr').count(),100);
    assert.equal(await apiPage.locator('#table-scroll').evaluate(el=>el.scrollTop),500);
    const coinPage=await browser.newPage();
    let historyCalls=0, missing=false, requestedRange;
    const historyCurrencies=[];
    await coinPage.route('https://api.coingecko.com/**',async route=>{
      const url=new URL(route.request().url()), path=url.pathname;
      const headers={'access-control-allow-origin':'*'};
      if(path.endsWith('/coins/markets')) return route.fulfill({json:[{
        id:'ethereum',symbol:'eth',name:'Ethereum',market_cap_rank:2,current_price:400,
      }],headers});
      if(path.endsWith('/simple/price')) return route.fulfill({
        json:{ethereum:{usd:400,eur:null,btc:.007}},headers
      });
      const cur=url.searchParams.get('vs_currency'), days=Number(url.searchParams.get('days'));
      if(path.endsWith('/market_chart/range')){
        requestedRange=Object.fromEntries(url.searchParams);
        const start=Number(requestedRange.from)*1000, end=Number(requestedRange.to)*1000;
        return route.fulfill({json:{prices:[[start-1,999],[start,5],[end-1000,6],[end,999]]},headers});
      }
      historyCalls++; historyCurrencies.push(cur+':'+days);
      if(cur==='btc' && !missing) return route.abort('failed');
      if(cur==='eur' && days===365) {
        await new Promise(resolve=>setTimeout(resolve,300));
        return route.fulfill({json:{prices:[[1,90],[2,110]]},headers}).catch(()=>{});
      }
      const series=cur==='usd'?[[1,390],[2,400]]:cur==='eur'?[[1,340],[2,350]]:[[1,.005],[2,.007]];
      return route.fulfill({json:{prices:series},headers});
    });
    await coinPage.goto(base+'/#coin?id=ethereum');
    await chartHas(coinPage,'USD',400);
    await coinPage.locator('#currency').selectOption('EUR');
    await chartHas(coinPage,'EUR',350);
    assert.match(await coinPage.locator('#conversion').textContent(),/EUR недоступна/);
    const beforeAmountChange=historyCalls;
    await coinPage.locator('#amount').fill('2');
    await chartHas(coinPage,'EUR',700);
    assert.equal(historyCalls,beforeAmountChange,'quantity never refetches chart');
    await coinPage.locator('#range').selectOption('365');
    await coinPage.waitForFunction(()=>document.getElementById('chart-note').textContent.includes('Загружаем'));
    await coinPage.locator('#currency').selectOption('BTC');
    await coinPage.getByRole('alert').waitFor();
    assert.equal(await coinPage.locator('#chart').isHidden(),true,'old EUR series does not display as BTC');
    assert.match(await coinPage.locator('#conversion').textContent(),/0,014 BTC/);
    missing=true;
    await coinPage.getByRole('button',{name:'Повторить'}).click();
    await chartHas(coinPage,'BTC',.014);
    await coinPage.waitForTimeout(380);
    await chartHas(coinPage,'BTC',.014);
    assert.deepEqual(await points(coinPage),[.01,.014]);
    assert.ok(historyCurrencies.includes('eur:7') && historyCurrencies.includes('btc:365'));
    await coinPage.locator('#amount').fill('1');
    await coinPage.locator('#range').selectOption('custom');
    await chooseDates(coinPage,day(-10),day(-9));
    await coinPage.waitForFunction(()=>Chart.getChart('chart')?.data.datasets[0].data.length===2);
    assert.equal(requestedRange.from,String(Date.parse(day(-10)+'T00:00:00Z')/1000));
    assert.equal(requestedRange.to,String(Date.parse(day(-8)+'T00:00:00Z')/1000));
    assert.deepEqual(await points(coinPage),[5,6]);
    console.log('Браузерная проверка: поиск, 3 раздела, Chart.js, конверсия, сохранение и синхронизация, 100 строк, обновление, 429, прокрутка, безопасный рендер, неверное количество, валютная история, устаревшие ответы и восстановление после ошибки сети.');
  } finally { await browser?.close(); server.kill(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
