'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),mirror=fs.readFileSync(path.join(root,'host/mirror.js'),'utf8'),core=fs.readFileSync(path.join(root,'android/assets/engine.js'),'utf8');
function fixture(mode){
 const env={};vm.createContext(env);
 vm.runInContext(mirror,env);vm.runInContext(fs.readFileSync(path.join(root,'host/ui.js'),'utf8'),env);vm.runInContext(core,env,{timeout:15000});
 const state={date:{ticksElapsed:400,monthsElapsed:0,monthProgress:1000,day:1},park:{name:'Test',cash:150000,bankLoan:20000,maxBankLoan:100000,rating:0,guests:0,value:1000,entranceFee:0,guestInitialCash:500,totalAdmissions:0,totalRideValueForMoney:0,suggestedGuestMaximum:100,guestGenerationProbability:50},scenario:{name:'Test',status:'inProgress',objective:{type:'guestsBy',guests:250,year:1},parkRatingWarningDays:0},flags:{open:false,freeParkEntry:true},research:{stage:'initial_research',funding:1,priorities:['gentle'],inventedItems:[{type:'ride',rideType:1,category:'rollercoaster',object:0}],uninventedItems:[]},objects:{ride:[{index:0,identifier:'test.twist',legacyIdentifier:'twist'}],station:[{index:0}],footpath_surface:[{index:0,flags:0}],footpath_railings:[{index:0}],small_scenery:[]},rides:[],entities:{staff:[],litter:[]},expenses:{},paused:false,headerComplete:true};
 const rows=[];
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){let a=[{type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true}];if(y===6&&x>2&&x<10)a.push({type:'footpath',baseZ:16,clearanceZ:32,edges:5,isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});rows.push([y*16+x,a]);}
 let id=0;const f=(kind,extra={})=>JSON.parse(env.externalReceive(JSON.stringify({protocol:6,session:'session-'+mode,id:++id,kind,...extra})));
 return {env,state,rows,f,hello:()=>f('hello',{width:16,height:16,profile:2,mode})};
}
{
 const a=fixture(0);assert.equal(a.hello().motors,167);
 assert.throws(()=>a.f('ready',{patch:a.state,rows:a.rows.slice(0,5)}),/Incomplete/);
 console.log('PASS incomplete mirror cannot start external motor runtime');
}
for(const mode of [0,1]){
 const a=fixture(mode);let x=a.hello();assert.equal(x.motors,167);assert.equal(x.phase,'sync');
 x=a.f('sync',{patch:a.state,rows:a.rows.slice(0,128)});assert.equal(x.mirror,128);
 const early=x.ui.find(a=>a.op==='open'&&a.descriptor.classification==='autonomous-park-ai');assert(early,'Original GUI must arrive during sync');assert.equal(x.engine.running,false);
 x=a.f('ready',{patch:a.state,rows:a.rows.slice(128)});assert.equal(x.mirror,256);
 console.log('ready',mode,x.engine,x.request);
 assert.equal(x.phase,'running');assert.equal(x.engine.running,false);
 const main=early;
 assert(main,'original main GUI missing');
 const w=main.descriptor.widgets;
 const click=name=>({kind:'onClick',window:main.id,index:w.findIndex(a=>a.name===name),name});
 x=a.f('run',{patch:a.state,uiEvents:[click('toggle')]});
 assert(x.engine.running||x.engine.cycles>0,'engine did not start '+JSON.stringify(x));
 let requests=[];
 for(let i=0;i<60;i++){
  const result=x.request?{id:x.request.id,result:{error:0,cost:0}}:undefined;
  if(x.request){requests.push(x.request);if(x.request.operation==='execute'){assert.equal(mode,1);if(x.request.name==='parksetparameter')a.state.flags.open=x.request.args.parameter===1;if(x.request.name==='parksetloan')a.state.park.bankLoan=x.request.args.value;}}
  a.state.date.ticksElapsed+=8;
  x=a.f('run',{patch:a.state,result});
 }
 console.log('final',mode,x.engine,'requests',requests.map(r=>r.operation+':'+r.name).slice(0,30));
 assert(x.engine.cycles>0||requests.length>0,'no original engine activity');
 if(mode===0)assert(!requests.some(r=>r.operation==='execute'));
 else assert(requests.some(r=>r.operation==='execute'),'management did not issue actual command');
 console.log('PASS real original 167-motor bundle running in independent external VM, mode '+mode);
}
{
 const a=fixture(1);a.hello();
 let x=a.f('sync',{patch:a.state,rows:a.rows.slice(0,128),settings:{profile:1,operation:1,policy:2}});
 const main=x.ui.find(z=>z.op==='open'&&z.descriptor.classification==='autonomous-park-ai'),w=main.descriptor.widgets;
 assert.equal(x.engine.operation,1);assert.equal(x.engine.policy,2);
 const change=(name,value)=>({kind:'onChange',window:main.id,index:w.findIndex(a=>a.name===name),name,value});
 const click=name=>({kind:'onClick',window:main.id,index:w.findIndex(a=>a.name===name),name});
 assert.equal(w.find(a=>a.name==='operationMode').isDisabled,false);
 assert.equal(w.find(a=>a.name==='scenarioLearning').isDisabled,false);
 x=a.f('sync',{uiEvents:[change('operationMode',2),change('scenarioLearning',1),click('toggle')]});
 assert.equal(x.engine.operation,2);assert.equal(x.engine.policy,1);
 assert.equal(x.engine.running,false);assert.equal(x.request,null);
 x=a.f('ready',{patch:a.state,rows:a.rows.slice(128)});
 x=a.f('run',{patch:a.state,uiEvents:[click('toggle')]});assert(x.engine.running);
 for(let i=0;i<30;i++){a.state.date.ticksElapsed+=16;x=a.f('run',{patch:a.state});assert.equal(x.request,null);}
 x=a.f('run',{uiEvents:[change('operationMode',0)]});
 assert.equal(x.engine.operation,0);assert.equal(x.engine.running,false);
 console.log('PASS profile, operation and scenario policy are selectable before full sync; native automation blocked until ready; Observe only issues zero requests; mode switch stops AI');
 // Large compatible knowledge: > former 300k cap; must be committed only after complete validated transfer.
 const knowledge={schema:1,layouts:{},motifs:{},observations:0,teachings:[]};
 for(let i=0;i<900;i++)knowledge.teachings.push({type:1,layout:'1:'+i+':aa:bb',family:'a'.repeat(420)+i,context:'standard',label:'learn',ratings:[500,400,300]});
 const raw=JSON.stringify(knowledge),count=Math.ceil(raw.length/16384);assert(raw.length>300000);
 for(let i=0;i<count;i++){
  x=a.f('run',{importPart:{id:'big',index:i,count,data:raw.slice(i*16384,(i+1)*16384)}});
  if(i===0){assert(x.notice.includes('Importing'));const first=a.env.externalExportShared();if(first){const v=JSON.parse(first)['autonomousParkAI.globalLearning.v1'];assert(!v||!v.teachings||v.teachings.length===0);}}
 }
 assert(x.notice.includes('Legacy knowledge merged'),x.notice);
 assert.equal(JSON.parse(a.env.externalExportShared())['autonomousParkAI.globalLearning.v1'].teachings.length,900);
 console.log('PASS '+raw.length+' character legacy knowledge transfer validates and commits only after last chunk');
}
