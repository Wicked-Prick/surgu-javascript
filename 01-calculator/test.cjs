const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync(process.argv[2],'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const cases=[
['1 , 5 + 2 =','3,5'],['8 - 3 =','5'],['7 * 8 =','56'],['8 / 2 =','4'],['8 / 0 =','Ошибка'],
['2 0 0 + 1 0 % =','220'],['2 0 0 * 1 0 % =','20'],['1 0 %','0,1'],
['2 MS AC 3 M+ AC 1 M- MR','4'],['2 MS AC 3 MS AC MR','3'],['2 MS MC MR','0'],
['9 + 2 AC 3 =','3'],['0 , , 2','0,2'],['1 + 1 = 5','5'],
['8 / 0 = 5 + 1 =','6'],['9 - 2 * 3 =','21'],['8 * 2 MS AC 1 + MR =','3'],
['1 2 +','12','12 +'],['1 2 + 7','7','12 + 7'],['1 2 + 7 =','19','12 + 7 ='],
['1 2 + 7 = 4','4',''],['1 2 + 7 = * 2 =','38','19 × 2 ='],
['2 + * 3 =','6','2 × 3 ='],['9 - 2 *','7','7 ×'],
['1 , 5 + 2 =','3,5','1,5 + 2 ='],['2 0 0 + 1 0 % =','220','200 + 10% ='],
['1 0 %','0,1','10%'],['8 / 0 =','Ошибка','8 ÷ 0 ='],
['8 / 0 = AC','0',''],['9 + 2 AC','0',''],['8 / 0 +','Ошибка','8 ÷ 0'],
['1 0 % 2','2',''],['2 0 0 + 1 0 % 2 =','202','200 + 2 ='],
['0 0 0 4','4',''],['1 , 0 0 + 2 , 5 0 =','3,5','1,00 + 2,50 ='],
['0 , 1 + 0 , 2 =','0,3','0,1 + 0,2 ='],
['5 - 8 = + 1 =','-2','-3 + 1 ='],['2 / , 5 =','4','2 ÷ 0,5 ='],
['2 0 0 - 1 0 % =','180','200 − 10% ='],['2 0 0 / 1 0 % =','2000','200 ÷ 10% ='],
['9 + = 2 =','11','9 + 2 ='],['2 9 * 0 = =','0','29 × 0 ='],
['3 MS AC 1 0 + MR MC =','13','10 + 3 ='],['0 M- MR','0',''],
[('9 ').repeat(40).trim() + ' + 0 =','999999999999','999999999999 + 0 =']
];
for(const [seq,expected,expectedExpression] of cases){
 const display={textContent:'0', classList:{toggle(){}}}, expression={textContent:''}, keys=[];
 const document={querySelector:s=>s==='#display'?display:s==='#expression'?expression:{append:b=>keys.push(b)},createElement:()=>({setAttribute(){},addEventListener(_,fn){this.click=fn}})};
 vm.runInNewContext(script,{document});
 assert.equal(keys.map(b=>b.textContent).join(' '),'M+ M- MR MS AC MC % ÷ 7 8 9 × 4 5 6 − 1 2 3 + 0 , =');
 const symbols={'/':'÷','*':'×','-':'−'};
 for(const k of seq.split(' '))keys.find(b=>b.textContent===(symbols[k]??k)).click();
 assert.equal(display.textContent,expected,seq);
 if(expectedExpression!==undefined) assert.equal(expression.textContent,expectedExpression,seq);
}
console.log(cases.length+' сценариев с нажатиями кнопок прошли');
