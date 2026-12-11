import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute, visibleCoins, debounce, portfolioTotals, parsePortfolio, convert} from '../src/model.js';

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
  assert.deepEqual(({...portfolioTotals(values,{a:25,b:44}),rows:undefined}),{rows:undefined, invested:160,current:163,pnl:3,hasUnknown:false});
  assert.equal(portfolioTotals(values,{a:25}).pnl,null);
});
test('converter does not invent a missing live rate',()=>{
  assert.equal(convert(1000,2,'EUR',{EUR:.9}),1800);
  assert.equal(convert(1000,2,'BTC',{BTC:1/50000}),.04);
  assert.equal(convert(1000,2,'BTC',{}),null);
});
test('debounce keeps only final input',async()=>{
  const got=[];
  const delayed=debounce(x=>got.push(x),10);
  delayed('a'); delayed('ab'); delayed('abc');
  assert.deepEqual(got,[]);
  await new Promise(resolve=>setTimeout(resolve,35));
  assert.deepEqual(got,['abc']);
});
