const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const cases = require('./cases.cjs');
const url = process.env.CALCULATOR_TEST_URL || 'http://127.0.0.1:8000/01-calculator/';
const names={'+':'Сложить','-':'Вычесть','*':'Умножить','/':'Разделить','=':'Равно','%':'Процент',',':'Десятичная запятая',AC:'Очистить ввод',MC:'Очистить память',MS:'Записать в память',MR:'Прочитать из памяти','M+':'Прибавить к памяти','M-':'Вычесть из памяти'};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined, args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:680}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    assert.equal((await page.goto(url))?.ok(), true);
    await page.getByRole('button', { name: 'Очистить ввод', exact: true }).waitFor();
    const btn=k=>page.getByRole('button',{name:names[k]??k,exact:true});
    const result=page.locator('#display'),expression=page.locator('#expression');
    const click=async(...ks)=>{for(const k of ks)await btn(k).click();};
    assert.equal(await page.getByRole('button').count(),23);
    for(const [seq,expected,expr] of cases){
      await click('AC','MC',...seq.split(' '));
      assert.equal(await result.textContent(),expected,seq);
      if(expr!==undefined)assert.equal(await expression.textContent(),expr,seq);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await click('AC','2'); await btn('MS').press('Enter');
    await click('AC'); await btn('MR').press('Space');
    assert.equal(await result.textContent(),'2');
    await page.reload(); await click('MR'); assert.equal(await result.textContent(),'0');
    await page.setViewportSize({width:1024,height:880}); await click('7','*','8','=');
    assert.equal(await result.textContent(),'56');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1024);
    assert.deepEqual(errors,[]);
    console.log(cases.length+' real Chromium click cases, 23 controls, keyboard activation, reset on reload, 320/1024 px and no page errors.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
