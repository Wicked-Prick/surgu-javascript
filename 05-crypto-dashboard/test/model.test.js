import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute, visibleCoins, debounce, portfolioTotals, parsePortfolio, multiplyQuote, positionSeries, optionalNumber, dateWindow, parseDateRange, rangeKey} from '../src/model.js';

test('hash routes use exact coin IDs',()=>{
  assert.deepEqual(parseRoute('#coin?id=bitcoin'),{page:'coin',id:'bitcoin'});
  assert.deepEqual(parseRoute('#coin?id=%3Cimg%3E'),{page:'market'});
  assert.deepEqual(parseRoute('#portfolio'),{page:'portfolio'});
});
test('search, price bounds and sorting combine without mutating original',()=>{
  const coins=[{name:'Bitcoin',symbol:'BTC',price:100},{name:'Bit test',symbol:'BIT',price:10},{name:'Bit null',symbol:'BLK',price:null}];
  let got=visibleCoins(coins,{query:'bit',min:'0',max:'100'},{field:'price',direction:1});
  assert.deepEqual(got.map(c=>c.name),['Bit test','Bitcoin']);
  assert.equal(coins[0].name,'Bitcoin');
  got=visibleCoins(coins,{query:'BIT',min:'',max:''},{field:'price',direction:-1});
  assert.deepEqual(got.map(c=>c.name),['Bitcoin','Bit test','Bit null']);
});
test('expired or invalid storage is safe; no made-up PnL',()=>{
  assert.deepEqual(parsePortfolio('oops'),[]);
  const values=[{coin:'a',name:'A',price:20,quantity:3},{coin:'b',name:'B',price:50,quantity:2}];
  assert.equal(parsePortfolio(JSON.stringify([...values,{coin:'x',name:'X',price:-1,quantity:2}])).length,2);
  assert.deepEqual(({...portfolioTotals(values,{a:25,b:44}),rows:undefined}),{rows:undefined, invested:160,current:163,pnl:3,hasUnknown:false,totalOverflow:false});
  assert.equal(portfolioTotals(values,{a:25}).pnl,null);
});
test('current quotes validate amount and overflow',()=>{
  assert.equal(multiplyQuote(900,2),1800);
  assert.equal(multiplyQuote(.02,2),.04);
  assert.equal(multiplyQuote(900,0),0);
  for(const amount of [null,NaN,Infinity,-1,1e308]) assert.equal(multiplyQuote(900,amount),null);
  for(const value of [null, '', '  ', false, [], {}]) assert.equal(optionalNumber(value),null);
  for(const rate of [null,NaN,Infinity,-1]) assert.equal(multiplyQuote(rate,2),null);
});
test('historical position scales the exact endpoint series, including zero and fractions',()=>{
  const points=[[1,4],[2,5]];
  assert.deepEqual(positionSeries(points,1.5),[[1,6],[2,7.5]]);
  assert.deepEqual(positionSeries(points,0),[[1,0],[2,0]]);
  assert.deepEqual(points,[[1,4],[2,5]]);
  assert.equal(positionSeries(points,null),null);
  assert.equal(positionSeries(points,-1),null);
  assert.equal(positionSeries([[1,Number.MAX_VALUE]],2),null);
  assert.equal(positionSeries([],1),null);
});
test('portfolio never renders an infinite total as a price',()=>{
  const tx={coin:'a',name:'A',price:1e308,quantity:1};
  const totals=portfolioTotals([tx,tx],{a:1e308});
  assert.equal(totals.invested,null);
  assert.equal(totals.current,null);
  assert.equal(totals.pnl,null);
  assert.equal(totals.totalOverflow,true);
});
test('debounce keeps only final input',async()=>{
  const got=[];
  const delayed=debounce(x=>got.push(x),10);
  delayed('a'); delayed('ab'); delayed('abc');
  assert.deepEqual(got,[]);
  await new Promise(resolve=>setTimeout(resolve,35));
  assert.deepEqual(got,['abc']);
});

test('custom periods validate UTC dates and include the entire last day',()=>{
  const now=Date.parse('2026-03-01T12:00:00Z');
  assert.deepEqual(dateWindow(now),{min:'2025-03-02',defaultFrom:'2026-02-23',max:'2026-03-01'});
  const ms=v=>Date.parse(v+'T00:00:00Z');
  const range=parseDateRange('2026-02-28','2026-02-28',now).range;
  assert.deepEqual(range,{start:ms('2026-02-28'),end:ms('2026-03-01')});
  assert.equal(parseDateRange('2025-03-02','2026-03-01',now).range.start,ms('2025-03-02'));
  for(const [a,b] of [['','2026-03-01'],['2026-02-29','2026-03-01'],
    ['2026-03-01','2026-02-28'],['2026-03-01','2026-03-02'],['2025-03-01','2026-03-01']]) {
    assert.ok(parseDateRange(a,b,now).error);
  }
  assert.notEqual(rangeKey('bitcoin',range,'USD'),rangeKey('bitcoin',1,'USD'));
  assert.notEqual(rangeKey('bitcoin',range,'USD'),rangeKey('bitcoin',range,'EUR'));
});
