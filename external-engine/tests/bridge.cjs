'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),bridge=fs.readFileSync(path.join(root,'bridge/OpenRCT2-Autonomous-Park-AI-External.js'),'utf8'),mirror=fs.readFileSync(path.join(root,'host/mirror.js'),'utf8'),core=fs.readFileSync(path.join(root,'android/assets/engine.js'),'utf8');
function fixture(mode,attack,training){
 let clock=10000,plugin,menu={},hooks={},window,windows=[],reads=0,storageReads=0,queue=[],native=[],frames=[],socketCount=0,closed=false,host,staleData=null;
 const flags={open:false,freeParkEntry:true},dt={ticksElapsed:400,monthsElapsed:0,monthProgress:1000,day:1};
 const park={name:'Bridge fixture',cash:150000,bankLoan:20000,maxBankLoan:100000,rating:0,guests:0,value:1000,entranceFee:0,guestInitialCash:500,totalAdmissions:0,totalRideValueForMoney:0,suggestedGuestMaximum:100,guestGenerationProbability:50,research:{stage:'initial_research',funding:1,priorities:['gentle'],inventedItems:[{type:'ride',rideType:1,category:'rollercoaster',object:0}],uninventedItems:[]},getFlag:k=>!!flags[k],getMonthlyExpenditure:k=>[0,0,0]};
 const ground={type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true},map={size:{x:16,y:16},rides:[],getTile(x,y){reads++;const a=[ground];if(y===6&&x>2&&x<10)a.push({type:'footpath',baseZ:16,clearanceZ:32,edges:5,isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});return {elements:a};},getAllEntities:()=>[]};
 let ride=null,trackNodes=[],legacyMemory=null;
 if(training){
    ride={id:87,type:52,name:'Test Woody',classification:'ride',status:'open',buildDate:2,mode:1,object:{identifier:'test.twist'},flags:2,breakdown:'none',excitement:650,intensity:500,nausea:250,isEmpty:false,guestCount:0,stations:[{start:{x:4*32,y:4*32,z:32},length:1,queueTime:0}],vehicles:[]};
    map.rides=[ride];park.research.inventedItems=[{type:'ride',rideType:52,category:'rollercoaster',object:0}];
    const xy=[[4,4],[5,4],[6,4],[7,4],[7,5],[7,6],[7,7],[6,7],[5,7],[4,7],[4,6],[4,5]];
    trackNodes=xy.map(([x,y],i)=>({x:x*32,y:y*32,z:32,direction:i<3?2:i<6?1:i<9?0:3,type:i===0?1:[3,6,9,11].includes(i)?16:0}));
    const original=map.getTile;map.getTile=function(x,y){const a=original(x,y).elements;const n=trackNodes.find(p=>p.x===x*32&&p.y===y*32);if(n)a.push({type:'track',baseZ:32,clearanceZ:48,ride:87,trackType:n.type,direction:n.direction,isGhost:false,sequence:0,hasChainLift:false});return {elements:a};};
    map.getRide=id=>id===87?ride:null;
    map.getTrackIterator=(p,i)=>{let at=trackNodes.findIndex(n=>n.x===p.x&&n.y===p.y);if(at<0)return null;return {get position(){return trackNodes[at];},get segment(){return {type:trackNodes[at].type};},next(){at=(at+1)%trackNodes.length;return true;},previous(){at=(at+trackNodes.length-1)%trackNodes.length;return true;}};};
 }
 const context={mode:'normal' ,paused:false,subscribe:(n,f)=>{hooks[n]=f;},getAllObjects:t=>t==='ride'?[{index:0,identifier:'test.twist',legacyIdentifier:'twist'}]:t==='station'?[{index:0}]:[],
 getTrackSegment:t=>({type:t,elements:[{x:0,y:0,z:0}]}),sharedStorage:{get(k){storageReads++;if(training&&k==='autonomousParkAI.globalLearning.v1'&&legacyMemory)return legacyMemory;throw Error('storage must not be used');}},getParkStorage(){storageReads++;throw Error('storage must not be used');},
 queryAction(n,a,cb){native.push(['query',n,a]);cb({error:0,cost:0});},
 executeAction(n,a,cb){native.push(['execute',n,a]);if(n==='parksetparameter')flags.open=a.parameter===1;if(n==='parksetloan')park.bankLoan=a.value;if(n==='parksetresearchfunding'){park.research.funding=a.fundingAmount;park.research.priorities=['transport','gentle','rollercoaster','thrill','water','shop','scenery'].filter((_,i)=>a.priorities&(1<<i));}cb({error:0,cost:0});}};
 const env={context,map,park,date:dt,scenario:{name:'Test',status:'inProgress',objective:{type:'guestsBy',guests:250,year:1},parkRatingWarningDays:0},network:{mode:'none',createSocket(){
    socketCount++;closed=false;let ev={};host={};vm.createContext(host);vm.runInContext(mirror,host);vm.runInContext(fs.readFileSync(path.join(root,'host/ui.js'),'utf8'),host);vm.runInContext(core,host);
    const s={on(n,f){ev[n]=f;return s;},connect(p,h,cb){assert.equal(p,47848);assert.equal(h,'127.0.0.1');queue.push(cb);return s;},
      write(data){const frame=JSON.parse(data);frames.push(frame);
        let reply;try{reply=host.externalReceive(data);}catch(e){if(!attack)console.error('HOST:',e);queue.push(()=>ev.error('session rejected'));return false;}
        if(attack&&frame.kind==='ready'){
          let forged=JSON.parse(reply);forged.request={id:999,operation:'execute',name:'parksetloan',args:{value:90000}};reply=JSON.stringify(forged);
        }
        staleData=()=>ev.data(reply+'\n');
        queue.push(()=>{if(!closed)ev.data(reply+'\n');});return true;},destroy(){closed=true;return s;}};
    return s;
 }},ui:{registerMenuItem(n,f){menu[n]=f;},openWindow(d){const w={...d,findWidget:n=>d.widgets.find(w=>w.name===n),bringToFront(){},close(){this.closed=true;if(d.onClose)d.onClose();}};windows.push(w);window=w;return w;},showError(a,b){console.error(a,b);},width:1024,height:768},console:{log(){}},registerPlugin:p=>{plugin=p;},now:()=>clock};
 vm.createContext(env);vm.runInContext('Date.now=now;'+bridge,env);
 plugin.main();plugin.main();assert.equal(Object.keys(menu).length,1);menu['Autonomous Park AI - External v0.48.2']();
 const step=()=>{clock+=25;dt.ticksElapsed++;hooks['interval.tick']();while(queue.length)queue.shift()();};
 const widget=n=>window.findWidget(n);
 for(let i=0;i<100;i++)step();assert.equal(reads,0);assert.equal(storageReads,0);assert.equal(socketCount,0);
 console.log('PASS stopped bridge performs zero native tile reads, storage accesses, or socket connections');
 assert(window.title.includes('v0.48.2 - External'));assert.equal(widget('operationMode').isDisabled,undefined);widget('update').onClick();widget('mode').onChange(mode);widget('toggle').onClick();for(let i=0;i<400;i++)step();
 assert(socketCount===1);assert(frames.some(f=>f.kind==='ready'));
 if(attack){assert(!native.some(a=>a[0]==='execute'));console.log('PASS unsolicited execute, no matching native query receipt: rejected before native mutation');return;}
assert(frames.some(f=>f.kind==='run'));const main=windows.find(w=>w.classification.startsWith('park-ai-external-')&&w.classification!=='park-ai-external-shell'&&w.title.includes('v0.48.2 - External'));assert(main,'Original main GUI not relayed');
 const get=(w,n)=>{const a=w.findWidget(n);assert(a,n+' missing');return a;};
 const act=(w,n)=>{get(w,n).onClick();for(let i=0;i<60;i++)step();};
 assert.equal(get(main,'toggle').text,'Start automation');
 assert(!native.some(a=>a[0]==='execute'));
 act(main,'modules');const modules=windows.find(w=>w.title==='Automation modules');assert(modules);
 for(let i=0;i<12&&!get(modules,'knowledgeBackup').isVisible;i++)act(modules,'modulesWindowNext');
 act(modules,'knowledgeBackup');assert(windows.some(w=>w.title==='AI knowledge backup'));
 act(main,'details');assert(windows.some(w=>w.title.includes('R&D')));
 act(main,'monitor');assert(windows.some(w=>w.title.includes('monitor')));
 act(main,'scenario');assert(windows.some(w=>w.title==='Scenario Intelligence'));
 act(main,'knowledge');const knowledge=windows.find(w=>w.title==='AI learning & telemetry');assert(knowledge);
 act(knowledge,'trainingAcademy');const academy=windows.find(w=>w.title==='AI Training Academy');assert(academy);
 for(const n of ['learn','reject','begin','finish','cancel','refresh'])get(academy,n);
 console.log('PASS original native GUI relayed, all eight panel routes and Academy controls visible');
 if(training){
    assert(get(academy,'trainingRide').items.includes('Test Woody #87'));
    act(academy,'learn');for(let i=0;i<400;i++)step();
    const data=JSON.parse(host.externalExportShared());
    const mem=data['autonomousParkAI.globalLearning.v1'];
    assert(mem&&mem.teachings&&mem.teachings.some(r=>r.label==='learn'),JSON.stringify(data).slice(0,2000)+JSON.stringify(get(academy,'trainingList').items));
    assert(!native.some(a=>a[0]==='execute'),'Teaching cannot alter native park');
    console.log('PASS original Academy Learn design verified mocked native iterator+ratings; shared external knowledge contains durable lesson payload');
    act(main,'toggle');for(let i=0;i<200;i++)step();
    // Stop management while selecting baseline, then play-driven modifications and native retest.
    act(main,'toggle');
    ride.excitement=300;ride.intensity=200;ride.nausea=100;
    act(academy,'begin');for(let i=0;i<400;i++)step();
    assert(JSON.stringify(get(academy,'trainingList').items).includes('TEACHING ride'),JSON.stringify(get(academy,'trainingList').items));
    ride.flags=0;ride.excitement=0;ride.intensity=0;ride.nausea=0;trackNodes[1].type=99;
    hooks['action.execute']({action:'trackplace',args:{ride:87},result:{error:0}});
    for(let i=0;i<500;i++)step();
    ride.flags=2;ride.excitement=650;ride.intensity=500;ride.nausea=250;
    act(academy,'finish');for(let i=0;i<400;i++)step();
    assert(JSON.stringify(get(academy,'trainingList').items).includes('Improved design learned'),JSON.stringify(get(academy,'trainingList').items));
    const updated=JSON.parse(host.externalExportShared())['autonomousParkAI.globalLearning.v1'];
    assert(updated.teachings.some(r=>r.label==='reject')&&updated.teachings.some(r=>r.label==='learn'));
    console.log('PASS original Academy Begin / Finish + learn uses distinct native geometry and fresh measured result');
    legacyMemory=updated;
    act(main,'update');const connection=windows.filter(w=>w.title.includes('Connect APK')).at(-1);assert(connection);
    act(connection,'importOld');for(let i=0;i<100;i++)step();
    assert.equal(storageReads,1);assert(get(connection,'error').text.includes('Legacy knowledge merged'),get(connection,'error').text);
    const persisted=host.externalExportShared();assert(JSON.parse(persisted)['autonomousParkAI.globalLearning.v1'].teachings.length>=2);
    const reloaded={};vm.createContext(reloaded);vm.runInContext(mirror,reloaded);vm.runInContext(fs.readFileSync(path.join(root,'host/ui.js'),'utf8'),reloaded);
    reloaded.externalRestoreShared(persisted);assert.equal(reloaded.externalExportShared(),'');vm.runInContext(core,reloaded);
    console.log('PASS explicit read-only legacy knowledge merge and external storage restore payload');
    return;
 }
 act(main,'toggle');for(let i=0;i<400;i++)step();
 assert(get(main,'status').text.includes('RUNNING'),get(main,'status').text);
 if(mode===0)assert(!native.some(a=>a[0]==='execute'));
 else{assert(native.some(a=>a[0]==='execute'&&a[1]==='parksetparameter'));assert(native.filter(a=>a[0]==='execute'&&a[1]==='parksetresearchfunding').length<=1,'Repeated research caused by stale metadata');assert(native.every(a=>a[0]!=='execute'||['parksetparameter','parksetloan','parksetresearchfunding','staffhire','ridesetprice','parksetentrancefee','parkmarketing'].includes(a[1])));}
 console.log('PASS actual lightweight bridge to original isolated engine: mode '+mode+' native events '+native.length);
 assert(frames.filter(f=>f.kind==='run').some(f=>f.rows.length===0),'unchanged tile deltas must not be sent again');
 console.log('PASS steady-state unchanged park tiles not retransmitted');
 const n=native.length,b=reads;hooks['map.change']();if(staleData)staleData();for(let i=0;i<50;i++)step();assert.equal(reads,b);assert.equal(native.length,n);assert(closed);
 console.log('PASS map change disconnects and ignores stale worker response');
 assert.equal(storageReads,0);
}
fixture(0);fixture(1);fixture(1,true);fixture(1,false,true);
