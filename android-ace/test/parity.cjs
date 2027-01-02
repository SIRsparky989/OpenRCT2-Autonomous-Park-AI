'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path');
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'atlasKernel.js'),'utf8'),ctx);
const fixtures=[];
let seed=475;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
for(let k=0;k<32;k++){
 const roots=Array.from({length:5+rand(125)},(_,index)=>({x:rand(65),y:rand(65),z:16+rand(32)*8,index}));
 const sectors=Array.from({length:1+rand(20)},(_,i)=>{
 const x=i%5,y=Math.floor(i/5);
 return {id:x+','+y,x,y,near:k%3?Array.from({length:Math.min(roots.length,20)},()=>rand(roots.length)):[],
 cells:Array.from({length:1+rand(20)},()=>{const ground=16+rand(20)*8;return{x:x*8+rand(8),y:y*8+rand(8),ground,top:ground+(rand(2)?16:0),wet:!!rand(2),owned:rand(10)!==0,occupied:Array.from({length:rand(4)},()=>{const lo=16+rand(30)*8;return{lo,hi:lo+8+rand(3)*8,ghost:rand(10)===0,removable:rand(4)===0};})};})};
 });
 fixtures.push({cycle:k,limited:k%2===0,roots,sectors});
}
fixtures.push({cycle:0,limited:false,roots:[],sectors:[]});
const args=process.argv.slice(2);assert(args.length,'Java CLI classpath required');
const p=cp.spawnSync('java',['-cp',args[0],'KernelCli'],{input:fixtures.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',maxBuffer:10*1024*1024});
assert.equal(p.status,0,p.stderr);const lines=p.stdout.trim().split('\n');assert.equal(lines.length,fixtures.length);
function eq(a,b){if(typeof a==='number'&&typeof b==='number'){assert(Math.abs(a-b)<1e-10,`${a} vs ${b}`);return;}if(a&&b&&typeof a==='object'&&typeof b==='object'){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort());for(const k of Object.keys(a))eq(a[k],b[k]);return;}assert.equal(a,b);}
for(let i=0;i<fixtures.length;i++){const j=ctx.createAceAtlasJob(fixtures[i]);let r;do{r=j.step(1000,1000);}while(!r.done);eq(JSON.parse(JSON.stringify(r.value)),JSON.parse(lines[i]));}
console.log('PASS '+fixtures.length+' detached Java/JS ranking parity cases');
