const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync(process.argv[2],'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const cases=[
['1 , 5 + 2 =','3,5'],['8 - 3 =','5'],['7 * 8 =','56'],['8 / 2 =','4'],['8 / 0 =','Ошибка'],
['2 0 0 + 1 0 % =','220'],['2 0 0 * 1 0 % =','20'],['1 0 %','0,1'],
['2 MS AC 3 M+ AC 1 M- MR','4'],['2 MS AC 3 MS AC MR','3'],['2 MS MC MR','0'],
['9 + 2 AC 3 =','3'],['0 , , 2','0,2'],['1 + 1 = 5','5'],
['8 / 0 = 5 + 1 =','6'],['9 - 2 * 3 =','21'],['8 * 2 MS AC 1 + MR =','3']
];
for(const [seq,expected] of cases){
 const display={textContent:'0', classList:{toggle(){}}}, keys=[];
 const document={querySelector:s=>s==='#display'?display:{append:b=>keys.push(b)},createElement:()=>({setAttribute(){},addEventListener(_,fn){this.click=fn}})};
 vm.runInNewContext(script,{document});
 assert.equal(keys.map(b=>b.textContent).join(' '),'M+ M- MR MS AC MC % ÷ 7 8 9 × 4 5 6 − 1 2 3 + 0 , =');
 const symbols={'/':'÷','*':'×','-':'−'};
 for(const k of seq.split(' '))keys.find(b=>b.textContent===(symbols[k]??k)).click();
 assert.equal(display.textContent,expected,seq);
}
console.log(cases.length+' сценариев с нажатиями кнопок прошли');
