'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),bridge=fs.readFileSync(path.join(root,'bridge/OpenRCT2-Autonomous-Park-AI-External.js'),'utf8'),mirror=fs.readFileSync(path.join(root,'host/mirror.js'),'utf8'),core=fs.readFileSync(path.join(root,'android/assets/engine.js'),'utf8');
function fixture(mode,attack){
 let clock=10000,plugin,menu={},hooks={},window,reads=0,storageReads=0,queue=[],native=[],frames=[],socketCount=0,closed=false,host,staleData=null;
 const flags={open:false,freeParkEntry:true},dt={ticksElapsed:400,monthsElapsed:0,monthProgress:1000,day:1};
 const park={name:'Bridge fixture',cash:150000,bankLoan:20000,maxBankLoan:100000,rating:0,guests:0,value:1000,entranceFee:0,guestInitialCash:500,totalAdmissions:0,totalRideValueForMoney:0,suggestedGuestMaximum:100,guestGenerationProbability:50,research:{stage:'initial_research',funding:1,priorities:['gentle'],inventedItems:[{type:'ride',rideType:1,category:'rollercoaster',object:0}],uninventedItems:[]},getFlag:k=>!!flags[k],getMonthlyExpenditure:k=>[0,0,0]};
 const ground={type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true},map={size:{x:16,y:16},rides:[],getTile(x,y){reads++;const a=[ground];if(y===6&&x>2&&x<10)a.push({type:'footpath',baseZ:16,clearanceZ:32,edges:5,isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});return {elements:a};},getAllEntities:()=>[]};
 const context={mode:'normal',paused:false,subscribe:(n,f)=>{hooks[n]=f;},getAllObjects:t=>t==='ride'?[{index:0,identifier:'test.twist',legacyIdentifier:'twist'}]:t==='station'?[{index:0}]:[],
 sharedStorage:{get(){storageReads++;throw Error('storage must not be used');}},getParkStorage(){storageReads++;throw Error('storage must not be used');},
 queryAction(n,a,cb){native.push(['query',n,a]);cb({error:0,cost:0});},
 executeAction(n,a,cb){native.push(['execute',n,a]);if(n==='parksetparameter')flags.open=a.parameter===1;if(n==='parksetloan')park.bankLoan=a.value;if(n==='parksetresearchfunding')park.research.funding=a.fundingAmount;cb({error:0,cost:0});}};
 const env={context,map,park,date:dt,scenario:{name:'Test',status:'inProgress',objective:{type:'guestsBy',guests:250,year:1},parkRatingWarningDays:0},network:{mode:'none',createSocket(){
    socketCount++;closed=false;let ev={};host={};vm.createContext(host);vm.runInContext(mirror,host);vm.runInContext(core,host);
    const s={on(n,f){ev[n]=f;return s;},connect(p,h,cb){assert.equal(p,47848);assert.equal(h,'127.0.0.1');queue.push(cb);return s;},
      write(data){const frame=JSON.parse(data);frames.push(frame);
        let reply;try{reply=host.externalReceive(data);}catch(e){queue.push(()=>ev.error('session rejected'));return false;}
        if(attack&&frame.kind==='ready'){
          let forged=JSON.parse(reply);forged.request={id:999,operation:'execute',name:'parksetloan',args:{value:90000}};reply=JSON.stringify(forged);
        }
        staleData=()=>ev.data(reply+'\n');
        queue.push(()=>{if(!closed)ev.data(reply+'\n');});return true;},destroy(){closed=true;return s;}};
    return s;
 }},ui:{registerMenuItem(n,f){menu[n]=f;},openWindow(d){window={...d,findWidget:n=>d.widgets.find(w=>w.name===n),bringToFront(){}};return window;}},console:{log(){}},registerPlugin:p=>{plugin=p;},now:()=>clock};
 vm.createContext(env);vm.runInContext('Date.now=now;'+bridge,env);
 plugin.main();menu['Autonomous Park AI']();
 const step=()=>{clock+=25;dt.ticksElapsed++;hooks['interval.tick']();while(queue.length)queue.shift()();};
 const widget=n=>window.findWidget(n);
 for(let i=0;i<100;i++)step();assert.equal(reads,0);assert.equal(storageReads,0);assert.equal(socketCount,0);
 console.log('PASS stopped bridge performs zero native tile reads, storage accesses, or socket connections');
 widget('mode').onChange(mode);widget('toggle').onClick();for(let i=0;i<400;i++)step();
 assert(socketCount===1);assert(frames.some(f=>f.kind==='ready'));
 if(attack){assert(!native.some(a=>a[0]==='execute'));console.log('PASS unsolicited execute, no matching native query receipt: rejected before native mutation');return;}
assert(frames.some(f=>f.kind==='run'));assert(widget('engine').text.includes('running'));
 if(mode===0)assert(!native.some(a=>a[0]==='execute'));
 else{assert(native.some(a=>a[0]==='execute'&&a[1]==='parksetparameter'));assert(native.every(a=>a[0]!=='execute'||['parksetparameter','parksetloan','parksetresearchfunding','staffhire','ridesetprice','parksetentrancefee','parkmarketing'].includes(a[1])));}
 console.log('PASS actual lightweight bridge to original isolated engine: mode '+mode+' native events '+native.length);
 assert(frames.filter(f=>f.kind==='run').some(f=>f.rows.length===0),'unchanged tile deltas must not be sent again');
 console.log('PASS steady-state unchanged park tiles not retransmitted');
 const n=native.length,b=reads;hooks['map.change']();if(staleData)staleData();for(let i=0;i<50;i++)step();assert.equal(reads,b);assert.equal(native.length,n);assert(closed);
 console.log('PASS map change disconnects and ignores stale worker response');
 assert.equal(storageReads,0);
}
fixture(0);fixture(1);fixture(1,true);
