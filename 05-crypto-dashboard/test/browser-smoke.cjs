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
    const context=await browser.newContext();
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
    await page.locator('#currency').selectOption('EUR');
    await page.waitForFunction(()=>document.getElementById('conversion').textContent.includes('59') && document.getElementById('conversion').textContent.includes('€'));
    await page.goBack();
    await page.getByRole('link',{name:'Bitcoin (BTC)'}).waitFor();
    await page.locator('#portfolio-link').click();
    await page.locator('#holding-coin').selectOption('bitcoin');
    const mirror=await context.newPage();
    await mirror.goto(base+'/?demo=1#portfolio');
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
    await apiPage.locator('#table-scroll').evaluate(el=>{el.scrollTop=500;});
    await apiPage.clock.fastForward(45_000);
    await apiPage.getByRole('alert').waitFor();
    assert.match(await apiPage.locator('#error-text').textContent(),/ограничил/);
    assert.equal(await apiPage.locator('#retry').isDisabled(),true);
    assert.equal(await apiPage.locator('#market-rows tr').count(),100);
    assert.equal(await apiPage.locator('#table-scroll').evaluate(el=>el.scrollTop),500);
    console.log('Браузерная проверка: поиск, 3 раздела, Chart.js, конверсия, сохранение и синхронизация, 100 строк, обновление, 429, прокрутка, безопасный рендер.');
  } finally { await browser?.close(); server.kill(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
