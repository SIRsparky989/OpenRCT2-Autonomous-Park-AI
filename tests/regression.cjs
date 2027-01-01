'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const { build, manifest } = require('../scripts/build.cjs');
// validateCandidate is new and the scheduler cursor replaces the old binary turn flag.
const names = manifest.modules.filter(m=>m.originalLines.length).flatMap(m => [...m.functions, ...m.variables]).filter(n=>n!=='validateCandidate'&&n!=='backgroundCursor'&&n!=='rankedShortlist'&&!['projectSupportIssue','flatSupportKey','flatSupportFingerprint','rememberedFlatSupport','rememberFlatSupport'].includes(n));
const owner = Object.fromEntries(manifest.modules.filter(m=>m.originalLines.length).flatMap(m => [...m.functions, ...m.variables].map(n => [n,m.id])));
const baselinePath = path.join(__dirname, '../reference/v0.21.4-original.js.txt');
const rawOriginal = fs.readFileSync(baselinePath, 'utf8');
const original = rawOriginal.replace('    registerPlugin({ name:', '    globalThis.__baseline = {' + names.map(n => 'get '+n+'(){return '+n+';},set '+n+'(v){'+n+'=v;}').join(',') + '};\n    registerPlugin({ name:');
assert.notEqual(original, rawOriginal);
const testBuild = build(true);
const production = fs.readFileSync(path.join(__dirname, '../OpenRCT2-Autonomous-Park-AI.js'), 'utf8');
assert.equal(production, build(), 'bundle is reproducible');
assert(!production.includes('__testEngines'), 'debug hooks not shipped');
let passes=0;
function check(name, run){if(process.env.TEST_FILTER&&!name.includes(process.env.TEST_FILTER))return;try{run();passes++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+'\n'+e.stack);process.exitCode=1;}}
function normal(v){
    return JSON.stringify(v, (k,x) => typeof x === 'undefined' ? '__undefined__' : typeof x === 'function' ? '__function__' : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
}
function equal(a,b,msg){assert.equal(normal(a),normal(b),msg);}
function clone(x){return x===undefined?undefined:JSON.parse(JSON.stringify(x));}
function sandbox(code, options = {}) {
    let plugin, seed=1209, callbacks={}, menu={}, logs=[], actions=[], parkStorage={}, sharedStorage={}, windows=[], timers=[];
    const flags={open:true,freeParkEntry:true,...options.flags};
    const rideObjects=[{index:0,identifier:'test.twist',legacyIdentifier:'twist'},{index:1,identifier:'test.food',legacyIdentifier:'food'}];
    const objects={ride:rideObjects,station:[{index:0}],footpath_surface:[{index:0,flags:0},{index:1,flags:8}],footpath_railings:[{index:0}],small_scenery:[]};
    const dt={monthsElapsed:2,monthProgress:22000,ticksElapsed:400};
    const park={guests:200,rating:820,cash:150000,bankLoan:20000,maxBankLoan:100000,value:100000,totalAdmissions:300,entranceFee:0,messages:[],
        research:{stage:'initial_research',funding:1,priorities:['gentle'],inventedItems:[],uninventedItems:[{type:'ride',rideType:1,category:'rollercoaster',object:0}]},
        getFlag:k=>!!flags[k],getMonthlyExpenditure:k=>[0,k==='shop_sales'?21000:0,0],...options.park};
    const staff=[], guests=[], litter=[], rides=options.rides||[];
    const size=options.size||16, tiles=new Map();
    const ground=()=>({type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true});
    function setTile(x,y,e){tiles.set(x+','+y,[ground(),...e]);}
    for(let x=3;x<=9;x++)setTile(x,6,[{type:'footpath',baseZ:16,clearanceZ:32,edges:(x>3?1:0)|(x<9?4:0),isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0}]);
    const map={size:{x:size,y:size},rides,getRide:id=>rides.find(r=>r.id===id),getTile:(x,y)=>({elements:tiles.get(x+','+y)||[ground()]}),getAllEntities:type=>type==='staff'?staff:type==='guest'?guests:type==='litter'?litter:[]};
    const store=(o)=>({get:k=>clone(o[k]),set:(k,v)=>{o[k]=clone(v);}});
    const ctx={mode:'normal',paused:false,sharedStorage:store(sharedStorage),getParkStorage:()=>store(parkStorage),getAllObjects:type=>objects[type]||[],
        formatString:(_f,n)=>String(n),subscribe:(name,fn)=>{(callbacks[name]||(callbacks[name]=[])).push(fn);},setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clearTimeout:()=>{},
        queryAction:(action,args,cb)=>{actions.push(['query',action,clone(args)]);if(options.deferQuery){ctx.pendingQuery=()=>cb({error:0,cost:0});return;}cb((options.rejectQuery||options.rejectAction===action)?{error:1,errorMessage:'mock rejection'}:{error:0,cost:0});},
        executeAction:(action,args,cb)=>{actions.push(['execute',action,clone(args)]);if(action==='ridecreate'){rides.push({id:42,type:args.rideType,classification:'ride',status:'closed',isEmpty:true,guestCount:0,buildDate:dt.monthsElapsed});cb({error:0,cost:0,ride:42});return;}if(action==='ridedemolish'){const i=rides.findIndex(r=>r.id===args.ride);if(i>=0)rides.splice(i,1);}if(action==='parksetloan')park.bankLoan=args.value; if(action==='staffhire')staff.push({staffType:['handyman','mechanic','security'][args.staffType]});if(action==='parksetparameter')flags.open=args.value===0;if(action==='parksetresearchfunding')park.research.funding=args.fundingAmount;cb({error:0,cost:0});}
    };
    const ui={width:360,height:300,registerMenuItem:(name,fn)=>{menu[name]=fn;},openWindow:d=>{const w={...d,findWidget:name=>d.widgets.find(x=>x.name===name),bringToFront:()=>{},close:()=>d.onClose&&d.onClose()};windows.push(w);return w;}};
    const env={context:ctx,network:{mode:'none'},ui,map,park,date:dt,scenario:{status:'inProgress',objective:{type:'guestsBy',guests:500,year:3},parkRatingWarningDays:0},console:{log:(...x)=>logs.push(x.join(' '))},registerPlugin:p=>{plugin=p;}};
    vm.createContext(env);
    vm.runInContext('Math.random=function(){return 0.123456789;}; Date.now=function(){return 100000;};',env);
    new vm.Script(code,{filename:code===original?'baseline-v0.21.4.js':'modular-v0.22.0.js'}).runInContext(env,{timeout:15000});
    assert(plugin,'plugin registered');
    const api=env.__baseline||new Proxy({}, {get:(_,n)=>env.__testEngines[owner[n]][n],set:(_,n,v)=>{env.__testEngines[owner[n]][n]=v;return true;}});
    return {env,api,plugin,callbacks,menu,logs,actions,parkStorage,sharedStorage,windows,ctx,park,dt,map,flags,setTile,staff,fire:(name,event)=>{for(const fn of callbacks[name]||[])fn(event);}};
}
function pair(options={}){return [sandbox(original,options),sandbox(testBuild,options)];}
function comparePair(label,fn,options={}){check(label,()=>{const [a,b]=pair(options);for(const k of features.concat(['compactGrowth'],intelligenceFeatures))b.api.state[k]=false;equal(normalizeTargetMessages(fn(a)),normalizeTargetMessages(fn(b)),label);});}
// Intentional management-policy changes may select different actions or produce
// different explanations. Still run both scenarios and all their behavioral assertions.
function invariantPair(label,fn,options={}){check(label,()=>{const [a,b]=pair(options);for(const k of features.concat(['compactGrowth'],intelligenceFeatures))b.api.state[k]=false;fn(a);fn(b);});}
function normalizeTargetMessages(value){
    const normalize=x=>typeof x==='string'?x.replace(/Ride slots used: (\d+)\/(\d+) per (month|2 months) \| resets in \d+ month\(s\)/g,'Ride builds: $1 | base target $2 / $3 (flexible)').replace(/Coaster reserve:/g,'Coaster preference:').replace(/one construction slot returned/g,'net construction count credited'):x;
    if(Array.isArray(value))return value.map(normalizeTargetMessages);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,normalizeTargetMessages(v)]));
    return normalize(value);
}
const features=['globalLearning','observeTracks','guestAwareness','trackCreativity'];
const intelligenceFeatures=['rideStatRequirements', 'proximityAnalysis', 'parkHeatmap', 'throughputAnalysis', 'pathNetworkAnalysis', 'guestStatistics'];
const newFeatures=['compactGrowth','liveTelemetry','useTelemetry','renovationLearning','adaptiveQueues','queueSizing','preventiveMaintenance','incidentRecoveryEnabled','autoRepair'];
function stateSubset(p){const s=p.api.state;return {running:s.running,busy:s.busy,cycles:s.cycles,actions:s.actions,decision:s.decision,trace:s.trace,attempts:s.attempts,log:s.log,ownedRides:s.ownedRides,ownedPaths:s.ownedPaths,snapshot:s.snapshot};}
check('production loads with no test-only exports',()=>{let p=sandbox(production);assert.equal(p.plugin.version,'0.41.2');assert.equal(p.env.__testEngines,undefined);p.plugin.main();assert(p.menu['Autonomous Park AI']);});
check('legacy functions and bindings present; initialized data matches except intentionally changed scheduler state',()=>{
    const [a,b]=pair();assert.equal(a.plugin.version,'0.21.4');assert.equal(b.plugin.version,'0.41.2');
    equal({...a.plugin,version:'0.41.2'},{...b.plugin});
    for(const n of names){if(n==='VERSION')continue;if(n==='SAVED_KEYS'){assert(b.api[n].includes('acquisitionJournal'));equal(a.api[n],Array.from(b.api[n]).filter(k=>k!=='acquisitionJournal'),n);continue;}if(n==='CATALOG'||n==='catalogByType'){
        // Three native rollerCoaster types were intentionally miscategorised in
        // the legacy catalog. Normalise only those explicit changed fields.
        const old=clone(a.api[n]),fresh=clone(b.api[n]);
        for(const t of [59,74,88]){
            const k=n==='CATALOG'?old.find(x=>x.type===t):old[t];
            const f=n==='CATALOG'?fresh.find(x=>x.type===t):fresh[t];
            assert.equal(f.cat,'rollercoaster');assert(f.dynamicNative);
            k.cat='rollercoaster';k.flat=true;k.tracked=true;k.advanced=true;delete k.importOnly;delete k.freeOnly;delete k.nativeCompactOnly;k.dynamicNative=true;
        }
        equal(old,fresh,n);continue;
    }if(n==='MODULE_KEYS'){equal(a.api[n],Array.from(b.api[n]).filter(x=>!features.concat(newFeatures,intelligenceFeatures,['legacyTracks']).includes(x)),n);continue;}if(n==='state'){const st={...b.api[n]};for(const k of features.concat(newFeatures,intelligenceFeatures)){assert.equal(st[k],true);delete st[k];}equal(a.api[n],st,n);continue;}equal(a.api[n],b.api[n],n);if(manifest.modules.find(m=>m.id===owner[n]).functions.includes(n))assert.equal(typeof b.api[n],'function',n);}
    assert(Object.isFrozen(b.env.__testEngines));
    for(const m of Object.values(b.env.__testEngines))assert(Object.isFrozen(m));
});
comparePair('main registration, storage keys, map save',p=>{p.plugin.main();p.api.restorePark();p.fire('map.save');return {events:Object.keys(p.callbacks).filter(k=>k!=='ride.breakdown'&&k!=='vehicle.crash'&&k!=='ride.ratings.calculate'),menu:Object.keys(p.menu),storage:p.parkStorage,shared:p.sharedStorage};});
check('construction targets are flexible across all profiles and share the existing refund ledger',()=>{
    for(let i=0;i<3;i++){
        const p=sandbox(testBuild);p.plugin.main();p.api.restorePark();p.api.state.profile=i;
        for(let j=0;j<12;j++)assert(p.api.consumeAttempt({cat:'gentle'}));
        const q=p.api.quota(2,i);assert.equal(q.target,[1,2,6][i]);assert.equal(q.used,12);assert(q.allowed);
        assert(p.api.refundAttempt(2,null,4,{cat:'gentle'}));assert.equal(p.api.quota(2,i).used,11);
        assert.equal(p.api.quota(2,(i+1)%3).used,11);
        p.api.persistPark();p.api.state.attempts={};p.api.state.storageLoaded=false;p.api.restorePark();assert.equal(p.api.quota(2,i).used,11);
    }
});
comparePair('park analysis, scenario risk, guest demand, staff plan',p=>{const s=p.api.analyse();return [s,p.api.scenarioObjective(),p.api.guestPreference(),p.api.ratingRisk(),p.api.staffingPlan(s),p.api.atmDemand(s),p.api.scenarioText(s)];});
check('dynamic financial and research plans for all three profiles remain affordable',()=>{for(let i=0;i<3;i++){const p=sandbox(testBuild);p.api.state.profile=i;const s=p.api.analyse(), e=p.env.__testEngines, b=e.reserves.projectBudget(s), f=e.projectCredit.loanPlanning(s,b);assert(b>=0&&b<=s.cash);assert(f.room<=s.maxLoan-s.loan);const r=e.loanRepayment.financePlan(s);assert(r&&r.args.value>=0&&r.repayment<=s.cash-e.reserves.financeReserve(s));assert(e.research.fundingChoice(s)>=0&&e.research.fundingChoice(s)<=3);}});
comparePair('credit, eligibility, costs and geometry utilities',p=>{let out=[];for(const type of [0,1,8,28,30,45,95,98,255]){const k=p.api.catalogKind(type);out.push([p.api.nativeCapability(type),k&&p.api.estimate(k,null)]);}out.push(p.api.pathArgs({x:4,y:3},16,{object:0,railings:0,flags:0}));out.push(p.api.safePath({x:4,y:5},16,{x:4,y:6},[],false));return out;});
comparePair('ride quality thresholds and terrain volumes',p=>{const a={cat:'rollercoaster',design:{signature:'test'}};return [p.api.veryWeak(a,[100,200,50]),!!p.api.qualityFailure(a,[600,1400,300]),p.api.layeredSpace({x:4,y:4},16,32,false),p.api.boatPartFree({x:4,y:4},16,-1),p.api.trackPartFree({x:4,y:4},32)];});
comparePair('learning state persists and restores',p=>{p.plugin.main();p.api.restorePark();p.api.learn(1,{signature:'test',library:false},65,false,null);p.api.persistPark();const saved=clone(p.parkStorage);p.api.state.designs={};p.api.state.storageLoaded=false;p.api.restorePark();return [p.api.state.designs,saved];});
invariantPair('dry preview decision never executes a native action',p=>{p.plugin.main();p.api.state.dry=true;p.api.cycle(true);assert.equal(p.actions.length,0);assert(!p.api.state.decision.startsWith('Stopped:'),p.api.state.decision);return {state:stateSubset(p),actions:p.actions};});
invariantPair('live loan repayment: query, revalidation, execution and accounting',p=>{p.plugin.main();p.api.state.running=true;p.api.cycle(false);assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='parksetloan'),JSON.stringify(p.actions));return {state:stateSubset(p),actions:p.actions,loan:p.park.bankLoan};});
invariantPair('rejected native query is not executed',p=>{p.plugin.main();p.api.state.running=true;p.api.cycle(false);assert(p.actions.some(a=>a[0]==='query'));assert(!p.actions.some(a=>a[0]==='execute'));return {state:stateSubset(p),actions:p.actions};},{rejectQuery:true});
invariantPair('stopping with an outstanding query invalidates its callback',p=>{p.plugin.main();p.api.state.running=true;p.api.cycle(false);assert(p.ctx.pendingQuery);p.api.stop('Test stop');p.ctx.pendingQuery();assert(!p.actions.some(a=>a[0]==='execute'));return {state:stateSubset(p),actions:p.actions};},{deferQuery:true});
invariantPair('UI main/menu windows and navigation',p=>{p.plugin.main();p.menu['Autonomous Park AI']();p.api.openResearch();p.api.openMonitor();for(const n of ['modules','details','monitor','toggle'])assert(p.windows[0].findWidget(n));assert(p.windows[1].findWidget('rdView'));assert(p.windows[2].findWidget('monFailure'));});
comparePair('map change resets park state and pending work',p=>{p.plugin.main();p.api.restorePark();p.api.state.running=true;p.api.state.cycles=4;p.api.state.attempts={2:5};p.fire('map.change');assert(!p.api.state.running);return {state:stateSubset(p),generation:p.api.state.generation,epoch:p.api.state.epoch,catalog:p.api.catalogState,perf:p.api.perf};});
invariantPair('native tick and background scheduling with AI off',p=>{p.plugin.main();p.api.state.autonomous=false;p.api.state.building=false;p.api.state.atm=false;p.api.state.marketing=false;p.api.state.ridePrices=false;p.api.state.shopPrices=false;p.api.state.entryPrices=false;p.api.state.running=true;p.dt.ticksElapsed=1000;p.fire('interval.tick');return {state:stateSubset(p),actions:p.actions};});
invariantPair('flat-ride construction planning on a mock park',p=>{
    p.park.bankLoan=0;p.park.guests=0;p.park.research.stage='finished_all';
    p.park.research.inventedItems=[{type:'ride',rideType:28,category:'shop',object:1},{type:'ride',rideType:21,category:'gentle',object:0}];
    p.plugin.main();p.api.state.dry=true;p.api.state.profile=2;
    const plan=p.api.constructionPlan(p.api.analyse(),null);
    assert(plan && plan.construction, p.api.state.buildNote+' | '+p.api.state.trace.join(' / '));
    console.log('Mock planner selected: '+plan.label);
    return {plan,note:p.api.state.buildNote,trace:p.api.state.trace,cursor:p.api.state.cursor};
});
function mockConstruction(p){
    p.park.bankLoan=0;p.park.guests=0;p.park.research.stage='finished_all';
    p.park.research.inventedItems=[{type:'ride',rideType:28,category:'shop',object:1},{type:'ride',rideType:21,category:'gentle',object:0}];
    p.plugin.main();p.api.state.profile=2;p.api.state.dry=true;
    const plan=p.api.constructionPlan(p.api.analyse(),null);
    assert(plan && plan.construction && plan.kind.flat);
    p.api.state.dry=false;p.api.state.running=true;p.api.restorePark();return plan;
}
check('construction query reject: never execute or count ride creation',()=>{
    const p=sandbox(testBuild,{rejectAction:'ridecreate'}),plan=mockConstruction(p);p.api.runConstruction(plan);
    for(let i=0;i<50 && p.api.buildContinuation;i++){const fn=p.api.buildContinuation;p.api.buildContinuation=null;fn();}
    assert(p.actions.some(a=>a[0]==='query'&&a[1]==='ridecreate'), JSON.stringify(p.actions)+' '+p.api.state.decision);
    assert(!p.actions.some(a=>a[0]==='execute'),JSON.stringify(p.actions));
    assert.equal(p.api.quota(p.dt.monthsElapsed,2).used,0);
});
invariantPair('failed track placement: demolish only newly created empty AI ride and refund slot',p=>{
    const plan=mockConstruction(p);p.api.runConstruction(plan);
    for(let i=0;i<100 && p.api.buildContinuation;i++){const fn=p.api.buildContinuation;p.api.buildContinuation=null;fn();}
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='ridecreate'),JSON.stringify(p.actions)+' '+p.api.state.decision);
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='ridedemolish'),JSON.stringify(p.actions)+' '+p.api.state.decision);
    assert.equal(p.map.rides.length,0);
    assert.equal(p.api.quota(p.dt.monthsElapsed,2).used,0);
    return {state:stateSubset(p),actions:p.actions};
},{rejectAction:'trackplace'});
comparePair('water-only volume, owned terrain and height restrictions',p=>{
    const water={type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:48,hasOwnership:true,hasConstructionRights:true};
    const old=p.map.getTile;p.map.getTile=(x,y)=>x===4&&y===4?{elements:[water]}:old(x,y);
    const pt={x:4,y:4};assert.equal(p.api.boatPartFree(pt,48,-1),true);assert.equal(p.api.boatPartFree(pt,64,-1),false);
    return [p.api.boatPartFree(pt,48,-1),p.api.boatPartFree(pt,64,-1),p.api.ownedBuildSpace(pt,64,32),p.api.layeredSpace(pt,48,32,false)];
});
comparePair('work scheduler yields and resumes with preserved memo',p=>{
    const job=p.api.startWork();let last;
    function slice(){return p.api.resumeWork(job,'mock',()=>{for(let i=0;i<80;i++)p.api.workCell('test:'+i);return 80;});}
    last=slice();assert.equal(last.done,false);last=slice();assert.equal(last.done,false);last=slice();assert.equal(last.done,true);
    return [last,p.api.perf,Object.keys(job.memo).length];
});
check('production interfaces expose exactly declared members and reject replacement',()=>{
    const instrumented=production.replace('    Object.freeze(engines);','    Object.freeze(engines); globalThis.__testEngines = engines;');
    const p=sandbox(instrumented), motors=p.env.__testEngines;
    for(const m of manifest.modules){
        const api=motors[m.id];assert(Object.isFrozen(api),m.id);
        equal(Object.keys(api).sort(),m.exports.slice().sort(),m.id);
        for(const [dep,symbols] of Object.entries(m.dependencies))for(const symbol of symbols)assert(Object.prototype.hasOwnProperty.call(motors[dep],symbol),m.id+' missing '+dep+'.'+symbol);
        for(const symbol of m.exports){const d=Object.getOwnPropertyDescriptor(api,symbol);assert.equal(!!d.set,m.writableExports.includes(symbol),m.id+'.'+symbol);}
    }
    assert.throws(()=>{motors.centralEngine.tick=()=>{};},TypeError);
});
// New v0.22.1 feature tests, enabled (not baseline equivalence tests).
const key='autonomousParkAI.globalLearning.v1';
function layout(types){return {steps:types.map((type,i)=>({type,x:i%4,y:Math.floor(i/4),z:0,dir:0,lift:false,parts:[]})),openTrack:false};}
function addDescriptors(p){p.ctx.getTrackSegment=t=>({type:t,beginDirection:0,endDirection:0,beginBank:0,endBank:0,beginSlope:0,endSlope:0,beginZ:0,elements:[{x:0,y:0,z:0}],allowsChainLift:true});}
check('global measured learning persists across parks/reloads; local failures and dry run excluded',()=>{
    let p=sandbox(testBuild);addDescriptors(p);p.plugin.main();let e=p.env.__testEngines;
    let d=layout([1,4,5,6,7,8,7,5]);
    assert(e.globalMemory.record(15,d,null,{physics:true,source:'ai'}));
    assert(e.globalMemory.assess(15,d).reject);
    assert(!e.globalMemory.record(15,d,null,{source:'site failure'}));
    let rotated={...d,steps:d.steps.slice(3).concat(d.steps.slice(0,3))};
    assert(e.globalMemory.assess(15,rotated).reject);
    p.fire('map.change');assert(e.globalMemory.assess(15,d).reject);
    let p2=sandbox(testBuild);addDescriptors(p2);Object.assign(p2.sharedStorage,clone(p.sharedStorage));p2.plugin.main();e=p2.env.__testEngines;
    assert(e.globalMemory.assess(15,d).reject);
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'existing'}));
    assert(!e.globalMemory.assess(15,d).reject);
    assert(!e.globalMemory.record(15,d,[820,650,350],{source:'existing'}));
    const saved=clone(p2.sharedStorage[key]);p2.api.state.dry=true;
    assert(!e.globalMemory.record(15,layout([1,0,9,10,11,12,13,14]),[900,600,300],{}));
    equal(p2.sharedStorage[key],saved);
    assert(e.globalMemory.motifs(15).length>0);
    assert(e.trackCreativity.observedMacros({type:15,inversions:true}).length>0);
});
check('thirst demand increases drink target and directs actual construction to unmet need',()=>{
    const p=sandbox(testBuild,{size:40,rides:[{id:2,type:30,classification:'stall',status:'open',stations:[{start:{x:4*32,y:6*32}}]},{id:3,type:21,classification:'ride',status:'open',stations:[{start:{x:6*32,y:6*32}}]}]});
    for(let x=10;x<34;x++)p.setTile(x,6,[{type:'footpath',baseZ:16,clearanceZ:32,edges:5,isQueue:false,isGhost:false,isSloped:false,object:0,surfaceObject:0,railingsObject:0}]);
    p.park.guests=100;p.park.bankLoan=0;p.park.cash=800000;p.park.research.stage='finished_all';
    p.park.research.inventedItems=[{type:'ride',rideType:30,category:'shop',object:1},{type:'ride',rideType:21,category:'gentle',object:0}];
    const get=p.map.getAllEntities;p.map.getAllEntities=t=>t==='guest'?Array.from({length:50},(_,i)=>({x:28*32,y:6*32,isInPark:true,cash:1000,thoughts:i<20?[{type:'thirsty',freshness:1}]:[]})):get(t);
    p.plugin.main();p.api.state.profile=2;p.api.state.dry=true;const e=p.env.__testEngines,r=e.guestAwareness.survey(p.api.analyse());
    assert.equal(r.services[30].open,1);assert.equal(r.services[30].target,2);assert(r.services[30].urgent);
    assert(e.guestAwareness.siteBias(r,30,{origin:{x:28,y:6}})>e.guestAwareness.siteBias(r,30,{origin:{x:4,y:6}}));
    const plan=p.api.constructionPlan(p.api.analyse(),null);
    assert(plan&&plan.kind.type===30,p.api.state.buildNote+' '+p.api.state.trace.slice(0,20).join(' / '));
    assert.equal(p.actions.filter(a=>a[0]==='execute').length,0);
});
check('passive existing and player coaster observers learn real ratings without native actions',()=>{
    const p=sandbox(testBuild,{size:40});addDescriptors(p);
    const tracks={};
    function ride(id,types,y){
        const r={id,type:15,classification:'ride',status:'open',buildDate:1,excitement:820+id,intensity:650,nausea:350,stations:[{start:{x:4*32,y:y*32}}]};
        tracks[y]=types.map((type,i)=>({type,position:{x:(4+i)*32,y:y*32,z:16,direction:0}}));
        tracks[y].forEach(t=>p.setTile(t.position.x/32,y,[{type:'track',baseZ:16,clearanceZ:48,ride:id,trackType:t.type,direction:0,isGhost:false}]));
        p.map.rides.push(r);
    }
    p.map.getTrackIterator=(pos,idx)=>{const a=tracks[pos.y/32];let i=0;return {get position(){return a[i].position;},get segment(){return {type:a[i].type};},next(){i=(i+1)%a.length;return true;}};};
    ride(8,[1,4,5,6,7,8,7,5],4);
    p.plugin.main();const e=p.env.__testEngines;
    e.trackObserver.pump();
    assert(p.sharedStorage[key],e.trackObserver.summary());assert(Object.values(p.sharedStorage[key].layouts).some(x=>x.source.existing));
    ride(9,[1,6,7,8,9,10,11,5],8);
    p.fire('action.execute',{action:'ridecreate',result:{error:0,ride:9},args:{rideType:15}});
    p.dt.ticksElapsed+=180;e.trackObserver.pump();p.dt.ticksElapsed+=40;e.trackObserver.pump();
    assert(Object.values(p.sharedStorage[key].layouts).some(x=>x.source.player),e.trackObserver.summary());
    assert.equal(p.actions.length,0);assert.equal(Object.keys(p.api.state.ownedRides).length,0);
});
check('track creativity favours diverse height and direction changes; toggle retains original policy',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,d=layout([1,4,5,6,7,8,7,5]);p.api.state.profile=2;
    const k={type:15,cat:'rollercoaster'},oval={oval:true,course:{longestFlat:14,liftGroups:1}},complex={switches:4,crossings:2,diagonal:3,banked:8,left:3,right:4,course:{substantial:3,gravityRises:2,longestFlat:4,liftGroups:1}};
    assert(e.trackCreativity.score(k,d,complex)>e.trackCreativity.score(k,d,oval));
    p.api.state.trackCreativity=false;assert.equal(e.trackCreativity.score(k,d,complex),0);
});
check('four new controls in module window, saved across restarts',()=>{
    const p=sandbox(testBuild);p.plugin.main();p.api.openModules();
    const w=p.windows[p.windows.length-1];for(const k of features)assert(w.widgets.some(x=>x.name==='m_'+k),k);
    p.api.setModule('globalLearning',false);assert.equal(p.sharedStorage['autonomousParkAI.modules.v1'].globalLearning,false);
});
const rootBackup='autonomousParkAI.globalLearning.backup.v1.';
const portableKey=rootBackup+'portable';
check('portable export is a detached snapshot; import merges exact results across devices without duplicates',()=>{
    const a=sandbox(testBuild);addDescriptors(a);a.plugin.main();let e=a.env.__testEngines;
    const d=layout([1,4,5,6,7,8,7,5]),d2=layout([1,0,9,10,11,12,13,14]);
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'player'}));
    assert(e.globalMemory.record(15,d2,null,{source:'ai',physics:true}));
    assert(e.learningBackup.portableExport().includes('Save this park'));
    const exported=clone(a.parkStorage[portableKey]);
    assert.equal(exported.data.observations,2);
    assert.deepEqual(Object.keys(exported.data).sort(),['layouts','motifs','observations','schema']);
    assert(e.globalMemory.record(15,d,[850,650,350],{source:'player'}));
    equal(a.parkStorage[portableKey],exported,'export detached from live memory');
    a.fire('map.save');equal(a.parkStorage[portableKey],exported);
    const b=sandbox(testBuild);addDescriptors(b);b.plugin.main();e=b.env.__testEngines;
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'existing'}));
    assert(e.globalMemory.record(15,d2,[700,600,300],{source:'ai'}));
    assert(e.globalMemory.record(15,d,[910,600,300],{source:'player'}));
    b.parkStorage[portableKey]=clone(exported);
    const before=e.globalMemory.snapshot();
    assert(e.learningBackup.portableImport().includes('1 new results'));
    assert.equal(e.globalMemory.snapshot().observations,4);
    assert(!e.globalMemory.assess(15,d2).reject,'previous good result overrides imported failure');
    equal(b.sharedStorage[rootBackup+'preImport'].data,e.memoryTransfer.normalize(before));
    const saved=clone(b.sharedStorage[key]);
    assert(e.learningBackup.portableImport().includes('Already imported'));
    equal(b.sharedStorage[key],saved);
    equal(b.parkStorage[portableKey],exported,'import does not change source');
    assert.equal(b.actions.length,0);assert.equal(Object.keys(b.api.state.ownedRides).length,0);
});
check('local backup merges rather than deletes; backup survives reload and can restore missing native memory',()=>{
    const a=sandbox(testBuild);addDescriptors(a);a.plugin.main();let e=a.env.__testEngines;
    const d=layout([1,4,5,6,7,8,7,5]);
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'player'}));
    e.learningBackup.localBackup();
    const archived=clone(a.sharedStorage[rootBackup+'manual']);
    assert(e.globalMemory.record(15,d,[850,650,350],{source:'player'}));
    equal(a.sharedStorage[rootBackup+'manual'],archived);
    e.learningBackup.localBackup();
    assert.equal(a.sharedStorage[rootBackup+'manual'].data.observations,2);
    const b=sandbox(testBuild);addDescriptors(b);
    b.sharedStorage[rootBackup+'manual']=clone(a.sharedStorage[rootBackup+'manual']);b.plugin.main();e=b.env.__testEngines;
    e.learningBackup.restoreLocal('manual');assert.equal(e.globalMemory.snapshot().observations,2);
    assert.equal(b.sharedStorage[rootBackup+'preImport'].data.observations,0);
    assert(e.learningBackup.restoreLocal('manual').includes('Already imported'));
});
check('automatic upgrade backup preserves original memory and survives reopening the same version',()=>{
    const a=sandbox(testBuild);addDescriptors(a);a.plugin.main();const d=layout([1,4,5,6,7,8,7,5]);
    a.env.__testEngines.globalMemory.record(15,d,[820,650,350],{source:'ai'});
    const b=sandbox(testBuild);addDescriptors(b);Object.assign(b.sharedStorage,clone(a.sharedStorage));
    b.sharedStorage[rootBackup+'lastVersion']='0.22.0';
    b.plugin.main();let e=b.env.__testEngines;
    assert.equal(b.sharedStorage[rootBackup+'upgrade'].data.observations,1);
    assert.equal(b.sharedStorage[rootBackup+'lastVersion'],'0.41.2');
    assert(e.globalMemory.record(15,d,[850,650,350],{source:'ai'}));
    const c=sandbox(testBuild);addDescriptors(c);Object.assign(c.sharedStorage,clone(b.sharedStorage));c.plugin.main();
    assert.equal(c.sharedStorage[rootBackup+'upgrade'].data.observations,1);
    assert.equal(c.env.__testEngines.globalMemory.snapshot().observations,2);
});
check('invalid, future or tampered storage cannot be overwritten; corrupt transfer fails without partial writes',()=>{
    const a=sandbox(testBuild);addDescriptors(a);const unknown={schema:99,layouts:{},motifs:{},observations:0};a.sharedStorage[key]=clone(unknown);a.plugin.main();
    const d=layout([1,4,5,6,7,8,7,5]),e=a.env.__testEngines;
    assert(!e.globalMemory.record(15,d,[820,650,350],{source:'ai'}));
    assert.throws(()=>e.globalMemory.snapshot(),/protected/i);
    assert.throws(()=>e.learningBackup.localBackup(),/protected/i);
    a.fire('map.save');equal(a.sharedStorage[key],unknown);
    const b=sandbox(testBuild);addDescriptors(b);b.plugin.main();let eb=b.env.__testEngines;
    eb.globalMemory.record(15,d,[820,650,350],{source:'ai'});eb.learningBackup.portableExport();
    const before=clone(b.sharedStorage);
    b.parkStorage[portableKey].data.observations=999;
    assert.throws(()=>eb.learningBackup.portableImport(),/observation total/);
    equal(b.sharedStorage,before);
    b.api.state.dry=true;assert.throws(()=>eb.learningBackup.portableExport(),/Analyse only/);
    b.api.state.dry=false;b.api.state.running=true;assert.throws(()=>eb.learningBackup.localBackup(),/Stop automation/);
    b.api.state.running=false;equal(b.sharedStorage,before);
});
check('failed pre-import backup or failed memory commit retains live records',()=>{
    const a=sandbox(testBuild);addDescriptors(a);a.plugin.main();const ea=a.env.__testEngines;
    const d=layout([1,4,5,6,7,8,7,5]);
    ea.globalMemory.record(15,d,[820,650,350],{source:'ai'});ea.learningBackup.portableExport();
    const b=sandbox(testBuild);addDescriptors(b);b.plugin.main();const eb=b.env.__testEngines;
    eb.globalMemory.record(15,d,[850,650,350],{source:'ai'});b.parkStorage[portableKey]=clone(a.parkStorage[portableKey]);
    const before=eb.globalMemory.snapshot(),set=b.ctx.sharedStorage.set;
    b.ctx.sharedStorage.set=(k,v)=>{if(k===rootBackup+'preImport')throw Error('mock backup failure');set(k,v);};
    assert.throws(()=>eb.learningBackup.portableImport(),/backup failure/);equal(eb.globalMemory.snapshot(),before);
    b.ctx.sharedStorage.set=(k,v)=>{if(k===key)throw Error('mock write failure');set(k,v);};
    assert.throws(()=>eb.learningBackup.portableImport(),/write failure/);equal(eb.globalMemory.snapshot(),before);
    equal(b.sharedStorage[rootBackup+'preImport'].data,before);
});
check('knowledge UI accessible from Modules; portable and local backup controls; closes on park change',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();p.api.openModules();
    const w=p.windows[p.windows.length-1],button=w.findWidget('knowledgeBackup');assert(button);
    button.onClick();const ui=p.windows[p.windows.length-1];
    for(const n of ['exportKnowledge','importKnowledge','createLearningBackup','restoreLearningBackup','restoreBeforeImport','restoreUpgradeBackup'])assert(ui.findWidget(n),n);
    const e=p.env.__testEngines; e.globalMemory.record(15,layout([1,4,5,6,7,8,7,5]),[820,650,350],{source:'ai'});
    ui.findWidget('exportKnowledge').onClick();assert(p.parkStorage[portableKey]);
    p.fire('map.change');assert.equal(p.api.state.memoryBackupWindow,null);
});
const terrainKey='autonomousParkAI.terrainRecovery.v1';
function terrainSandbox(opts={}){
    const p=sandbox(testBuild,{size:32,...opts}),tiles=new Map(),oldGet=p.map.getTile,oldExec=p.ctx.executeAction;
    function put(x,y,z,slope,extras=[]){tiles.set(x+','+y,[{type:'surface',baseZ:z,clearanceZ:z,slope,waterHeight:0,parkFences:0,hasOwnership:true,hasConstructionRights:true},...extras]);}
    p.map.getTile=(x,y)=>tiles.has(x+','+y)?{elements:tiles.get(x+','+y)}:oldGet(x,y);
    p.ctx.executeAction=(action,args,cb)=>{
        if(action==='landsetheight'){p.actions.push(['execute',action,clone(args)]);if(!opts.noTerrainEffect)put(args.x/32,args.y/32,args.height*8,args.style);cb({error:0,cost:0});return;}
        oldExec(action,args,cb);
    };
    p.put=put;p.land=(x,y)=>p.map.getTile(x,y).elements[0];
    addDescriptors(p);return p;
}
function captureTile(p,e,token,id,x,y,before,last,prev){
    p.put(x,y,last.z,last.slope);
    return e.terrainRecovery.capture(token,id,{p:{x,y},before,last},prev);
}
function recordedCoaster(p,token,createRecord=true){
    const e=p.env.__testEngines,id=10,site={origin:{x:8,y:12},en:{x:8,y:11},ex:{x:8,y:13},dir:0,paths:[],
        design:{signature:'mock-native-terrain',openTrack:false,steps:[{type:1,x:0,y:0,z:0,dir:0,lift:false,parts:[{x:0,y:0,z:0}]}],foot:[],metrics:{sequence:['mock'],canonical:'mock'}}};
    p.map.rides.push({id,type:15,name:'Terrain test',classification:'ride',status:'closed',buildDate:2,isEmpty:true,guestCount:0});
    p.put(8,12,16,0,[{type:'track',baseZ:16,ride:id,trackType:1,direction:0,isGhost:false}]);
    p.put(8,11,16,0,[{type:'entrance',baseZ:16,ride:id,direction:0,isGhost:false}]);
    p.put(8,13,16,0,[{type:'entrance',baseZ:16,ride:id,direction:0,isGhost:false}]);
    p.map.getTrackIterator=()=>({position:{x:8*32,y:12*32,z:16,direction:0},segment:{type:1},next:()=>true});
    if(createRecord){e.assetOwnership.recordRide({kind:{type:15,tracked:true,advanced:true,cat:'rollercoaster'},site,z:16},id,1000,2,token);e.terrainRecovery.owned(token,id);}
    const a=p.api.state.ownedRides[id];a.retire=true;assert(e.assetOwnership.stillOwned(a,p.map.getRide(id)),e.assetOwnership.ownershipIssue(a,p.map.getRide(id)));
    return a;
}
check('completed coaster journal survives save/reload and real maintenance demolition restores first exact height and slope',()=>{
    const p=terrainSandbox();p.plugin.main();p.api.restorePark();let e=p.env.__testEngines;
    let token=captureTile(p,e,null,10,15,15,{z:32,slope:3},{z:64,slope:0});
    token=captureTile(p,e,token,10,15,15,{z:32,slope:3},{z:80,slope:0},{z:64,slope:0});
    recordedCoaster(p,token);p.fire('map.save');
    assert.equal(p.parkStorage[terrainKey].jobs[token].status,'owned');
    const q=terrainSandbox();Object.assign(q.parkStorage,clone(p.parkStorage));q.plugin.main();
    // Load native ride before ownership is restored, as the real game does.
    q.map.rides.push({id:10,type:15,name:'Terrain test',classification:'ride',status:'closed',buildDate:2,isEmpty:true,guestCount:0});
    q.api.restorePark();q.map.rides.pop();q.put(15,15,80,0);
    const a=recordedCoaster(q,token,false);e=q.env.__testEngines;
    assert.equal(a.terrainRecoveryId,token);q.api.state.running=true;
    assert(!e.terrainRecovery.pump(),'never restore while the ride is retained');
    e.maintenanceExecutor.runMaintenance({maintenance:true,asset:a,action:'ridedemolish',args:{ride:10,modifyType:0},label:'Remove rejected terrain coaster',reason:'failed ratings'});
    assert(!q.map.getRide(10));assert(!q.api.state.ownedRides[10]);
    assert.equal(q.parkStorage[terrainKey].jobs[token].status,'pending');
    q.dt.ticksElapsed+=16;
    assert(e.terrainRecovery.pump(),e.terrainRecovery.summary());
    assert.equal(q.land(15,15).baseZ,32);assert.equal(q.land(15,15).slope,3);
    assert(!q.parkStorage[terrainKey].jobs[token]);assert(q.actions.some(x=>x[0]==='execute'&&x[1]==='landsetheight'&&x[2].height===4&&x[2].style===3));
    assert(!q.sharedStorage[terrainKey],'terrain must be park local');
});
check('adjacent guest, path, budget or native rejection defers recovery; successful retry restores exact terrain',()=>{
    const p=terrainSandbox();p.plugin.main();const e=p.env.__testEngines,t=captureTile(p,e,null,10,15,15,{z:32,slope:1},{z:64,slope:0});
    assert(e.terrainRecovery.release(t,10));p.api.state.running=true;
    p.put(15,16,16,0,[{type:'footpath',baseZ:16}]);
    assert(!e.terrainRecovery.pump());assert.equal(p.land(15,15).baseZ,64);
    p.put(15,16,16,0);const get=p.map.getAllEntities;p.map.getAllEntities=type=>type==='guest'?[{x:15*32,y:15*32}]:get(type);
    p.dt.ticksElapsed+=100;assert(!e.terrainRecovery.pump());
    p.map.getAllEntities=get;
    const query=p.ctx.queryAction;
    p.ctx.queryAction=(action,args,cb)=>action==='landsetheight'?cb({error:0,cost:5000}):query(action,args,cb);
    p.park.cash=1;p.dt.ticksElapsed+=100;assert(e.terrainRecovery.pump());assert.equal(p.land(15,15).baseZ,64);
    p.park.cash=500000;p.ctx.queryAction=(action,args,cb)=>action==='landsetheight'?cb({error:1,errorMessage:'mock blocked'}):query(action,args,cb);
    p.dt.ticksElapsed+=130;assert(e.terrainRecovery.pump());assert.equal(p.land(15,15).baseZ,64);
    p.ctx.queryAction=query;p.dt.ticksElapsed+=130;assert(e.terrainRecovery.pump());
    assert.equal(p.land(15,15).baseZ,32);assert.equal(p.land(15,15).slope,1);
});
check('manual terrain changes and overlapping later AI changes are permanently protected',()=>{
    const p=terrainSandbox();p.plugin.main();const e=p.env.__testEngines;
    let t=captureTile(p,e,null,10,15,15,{z:32,slope:1},{z:64,slope:0});
    t=captureTile(p,e,t,10,17,15,{z:32,slope:1},{z:64,slope:0});
    t=captureTile(p,e,t,10,19,15,{z:32,slope:1},{z:64,slope:0});
    p.put(15,15,96,0);
    p.fire('action.execute',{action:'landsetheight',args:{x:17*32,y:15*32,height:8,style:0},result:{error:0}});
    const t2=captureTile(p,e,null,11,19,15,{z:64,slope:0},{z:80,slope:0});
    assert(e.terrainRecovery.release(t,10));p.api.state.running=true;assert(!e.terrainRecovery.pump());
    const job=p.parkStorage[terrainKey].jobs[t];assert(job.tiles['15,15'].protected);assert(job.tiles['17,15'].protected);assert(job.tiles['19,15'].protected);
    assert.equal(p.land(15,15).baseZ,96);assert.equal(p.land(17,15).baseZ,64);assert.equal(p.land(19,15).baseZ,80);
    assert(e.terrainRecovery.release(t2,11));p.dt.ticksElapsed+=16;assert(e.terrainRecovery.pump());assert.equal(p.land(19,15).baseZ,64);
    assert(!e.terrainRecovery.pump());
});
check('failed construction immediate rollback is not applied twice; unresolved edits survive, old rides have no guessed journal',()=>{
    const p=terrainSandbox();p.plugin.main();const e=p.env.__testEngines;
    let t=captureTile(p,e,null,10,15,15,{z:32,slope:2},{z:64,slope:0});
    t=captureTile(p,e,t,10,18,15,{z:48,slope:1},{z:80,slope:0});
    assert(e.terrainRecovery.release(t,10));
    p.put(15,15,32,2);e.terrainRecovery.syncRestored(t,{p:{x:15,y:15},last:{z:32,slope:2}});
    assert(!p.parkStorage[terrainKey].jobs[t].tiles['15,15']);
    assert(!e.terrainRecovery.release(undefined,77));p.api.state.running=true;
    assert(e.terrainRecovery.pump());assert.equal(p.land(18,15).baseZ,48);assert.equal(p.land(18,15).slope,1);
    assert.equal(p.actions.filter(x=>x[0]==='execute'&&x[1]==='landsetheight').length,1);
});
check('stop or park switch invalidates deferred native queries; dry mode never changes terrain',()=>{
    const p=terrainSandbox({deferQuery:true});p.plugin.main();const e=p.env.__testEngines,t=captureTile(p,e,null,10,15,15,{z:32,slope:1},{z:64,slope:0});
    assert(e.terrainRecovery.release(t,10));p.api.state.running=true;p.api.state.dry=true;assert(!e.terrainRecovery.pump());p.api.state.dry=false;
    assert(e.terrainRecovery.pump());let resume=p.ctx.pendingQuery;p.api.stop('Stop terrain test');resume();
    assert.equal(p.actions.filter(x=>x[0]==='execute'&&x[1]==='landsetheight').length,0);
    assert(p.parkStorage[terrainKey].jobs[t]);p.api.state.running=true;p.dt.ticksElapsed+=130;assert(e.terrainRecovery.pump());resume=p.ctx.pendingQuery;
    p.fire('map.change');delete p.parkStorage[terrainKey];resume();
    assert.equal(p.actions.filter(x=>x[0]==='execute'&&x[1]==='landsetheight').length,0);
    assert.equal(e.terrainRecovery.summary(),'');
});
check('native success without verified height keeps journal; actual success on retry clears it',()=>{
    const p=terrainSandbox({noTerrainEffect:true});p.plugin.main();const e=p.env.__testEngines,t=captureTile(p,e,null,10,15,15,{z:32,slope:1},{z:64,slope:0});
    assert(e.terrainRecovery.release(t,10));p.api.state.running=true;assert(e.terrainRecovery.pump());
    assert.equal(p.land(15,15).baseZ,64);assert(p.parkStorage[terrainKey].jobs[t]);
    p.ctx.executeAction=(action,args,cb)=>{p.put(args.x/32,args.y/32,args.height*8,args.style);cb({error:0,cost:0});};
    p.dt.ticksElapsed+=130;assert(e.terrainRecovery.pump());assert(!p.parkStorage[terrainKey].jobs[t]);
    assert.equal(p.land(15,15).baseZ,32);
});

const traceKey='autonomousParkAI.learningTrace.v1';
check('learning trace records player and existing provenance without altering memory or motif score',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines;
    const d=layout([1,12,15,43,12,15,42,0]);d.signature='training';d.features=['observed course 12-15-43'];
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'player'}));
    assert(e.globalMemory.record(15,d,[830,650,350],{source:'existing'}));
    const known=p.sharedStorage[traceKey].origins['15:12,15,43'];equal(known.sources,['player','existing']);
    const before=e.globalMemory.snapshot(),old=e.globalMemory.motifBias(15,d.steps),reported=[];
    assert.equal(e.globalMemory.motifBias(15,d.steps,reported),old);
    const cap=e.learningTrace.capture({type:15,cat:'rollercoaster'},d);
    assert(cap);assert.equal(cap.rawMotifBias,old);assert(cap.scoringMatches.length);
    assert.equal(cap.selectedGeneratorMacros[0].seq,'12,15,43');
    equal(cap.selectedGeneratorMacros[0].knownSources,['player','existing']);
    equal(e.globalMemory.snapshot(),before);assert.equal(p.actions.length,0);
});
check('chosen build snapshot links to owned ride, records native outcomes after reload and deduplicates',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines;
    const d=layout([1,12,15,43,12,15,42,0]);d.signature='chosen';d.features=['observed course 12-15-43'];
    const k={type:15,cat:'rollercoaster'};
    e.globalMemory.record(15,d,[820,650,350],{source:'player'});
    const cap=e.learningTrace.capture(k,d);
    e.globalMemory.record(15,d,[830,650,350],{source:'ai'});
    const a={id:10,type:15,name:'Provoker',built:2,design:d};
    e.learningTrace.complete(cap,k,a);
    assert(a.learningTraceId);
    const old=p.sharedStorage[traceKey].builds[0];
    equal(old.selectedGeneratorMacros[0].knownSources,['player']); // selection frozen BEFORE outcome
    const q=sandbox(testBuild);addDescriptors(q);Object.assign(q.sharedStorage,clone(p.sharedStorage));q.plugin.main();
    const f=q.env.__testEngines;const saved=clone(a);
    f.learningTrace.result(saved,d,[550,937,582],false);
    f.learningTrace.result(saved,d,[550,937,582],false);
    f.learningTrace.result({...saved,id:11},d,[800,600,300],false);
    f.learningTrace.result(saved,layout([1,4,5,6,7,8,7,5]),[800,600,300],false);
    f.learningTrace.result(saved,d,null,true);
    const row=q.sharedStorage[traceKey].builds[0];assert.equal(row.rideName,'Provoker');
    equal(row.results.map(x=>x.key),['550:937:582','physics']);assert(row.results[1].hard);
    assert.equal(q.actions.length,0);
});
check('ownership hook persists trace ID and outcome review uses it rather than guessing',()=>{
    const p=terrainSandbox();p.plugin.main();p.api.restorePark();const e=p.env.__testEngines;
    let a=recordedCoaster(p,null);const k={type:15,tracked:true,advanced:true,cat:'rollercoaster'};
    const d=a.design,cap=e.learningTrace.capture(k,d);
    assert(cap);e.assetOwnership.recordRide({kind:k,site:a.site,z:16},a.id,1000,2,null,cap);
    a=p.api.state.ownedRides[10];assert(a.learningTraceId);
    assert(Object.values(p.parkStorage).some(x=>x.ownedRides&&x.ownedRides[10]&&x.ownedRides[10].learningTraceId===a.learningTraceId));
    const r=p.map.getRide(10);Object.assign(r,{excitement:550,intensity:937,nausea:582});
    e.designExperience.learn(15,a.design,60,false,r);
    equal(p.sharedStorage[traceKey].builds[0].results.map(x=>x.key),['550:937:582']);
});
check('trace stays independent of dry runs, existing data, future schema and failed writes',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines;
    const d=layout([1,12,15,43,12,15,42,0]),k={type:15,cat:'rollercoaster'};
    p.sharedStorage[traceKey]={schema:99,untouched:true};const prev=clone(p.sharedStorage[traceKey]);
    assert(e.globalMemory.record(15,d,[820,650,350],{source:'player'}));
    assert.equal(e.learningTrace.capture(k,d),null);equal(p.sharedStorage[traceKey],prev);
    delete p.sharedStorage[traceKey]; p.api.state.dry=true;assert.equal(e.learningTrace.capture(k,d),null);
    assert(!e.globalMemory.record(15,d,[830,650,350],{source:'player'}));
    assert(!p.sharedStorage[traceKey]);p.api.state.dry=false;
    const cap=e.learningTrace.capture(k,d);assert(cap);assert(cap.scoringMatches.length);assert(cap.scoringMatches.every(x=>!x.knownSources.length));
    const set=p.ctx.sharedStorage.set;p.ctx.sharedStorage.set=(k,v)=>{if(k===traceKey)throw Error('trace disk full');set(k,v);};
    assert(e.globalMemory.record(15,d,[830,650,350],{source:'player'}));
    const a={id:10,type:15,name:'test',built:2,design:d};
    e.learningTrace.complete(cap,k,a);assert(!a.learningTraceId);assert(!p.sharedStorage[traceKey]);assert.equal(e.globalMemory.snapshot().observations,2);
});
check('changed design is recaptured honestly and trace history remains bounded',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines;
    const d=layout([1,12,15,43,12,15,42,0]),d2=layout([1,4,5,6,7,8,7,5]),k={type:15,cat:'rollercoaster'};
    const cap=e.learningTrace.capture(k,d);assert(cap);
    for(let i=0;i<122;i++)e.learningTrace.complete(cap,k,{id:i,type:15,built:2,name:'test',design:d2});
    const rows=p.sharedStorage[traceKey].builds;assert.equal(rows.length,120);
    assert.equal(rows[0].rideId,2);assert.equal(rows[0].stage,'completion-recheck-after-design-change');
    assert.equal(rows[0].layout,e.globalMemory.layoutKey(15,d2));
});

// v0.22.4 adaptive marketing. The only modified functional motor.
const campaignCosts=[500,500,500,500,3500,2000];
function adPark(profile,options={}){
    const p=sandbox(testBuild,{flags:{freeParkEntry:false,unlockAllPrices:true,...options.flags},park:{
        cash:2000000,guests:100,rating:850,entranceFee:120,guestInitialCash:500,suggestedGuestMaximum:2500,totalAdmissions:100,
        getMonthlyExpenditure:()=>[0,0,0],...options.park
    },rides:[
        {id:11,name:'Coaster',type:15,classification:'ride',status:'open',excitement:850,intensity:700,nausea:350,price:[45],stations:[{queueTime:0}],profit:1000,downtime:0},
        {id:12,name:'Drink',type:30,classification:'stall',status:'open',object:{shopItem:4},price:[20]}
    ]});
    p.plugin.main();p.api.restorePark();p.api.state.profile=profile;
    p.env.scenario.objective={type:'guestsBy',guests:3000,year:1};
    return p;
}
function adPlan(p){const e=p.env.__testEngines;return e.marketing.marketingPlan(e.parkAnalysis.analyse());}
function acceptAd(p,plan){
    const e=p.env.__testEngines;
    p.park.cash-=campaignCosts[plan.args.type]*plan.args.duration;
    e.marketing.observeMarketing({action:'parkmarketing',args:plan.args,result:{error:0}});
}
check('all three profiles may use all six distinct native campaign types beyond former caps',()=>{
    for(let profile=0;profile<3;profile++){
        const p=adPark(profile),types=[],durations=[];
        for(let i=0;i<7;i++){
            const plan=adPlan(p);
            if(!plan)break;
            assert(!types.includes(plan.args.type),'must not overwrite active campaign');
            assert(plan.args.duration>=1&&plan.args.duration<256);
            types.push(plan.args.type);durations.push(plan.args.duration);acceptAd(p,plan);
        }
        assert.equal(types.length,6,'profile '+profile+': '+JSON.stringify(types));
        assert(durations.some(x=>x>[2,4,6][profile]),'no former duration cap: '+durations);
        assert.equal(adPlan(p),null);assert(p.park.cash>=p.env.__testEngines.reserves.financeReserve(p.api.analyse()));
        console.log('Mock profile '+profile+': '+types.length+' campaigns, durations '+durations.join('/'));
    }
});
check('sufficient visitor growth or reached goal produces zero ads even in Aggressive',()=>{
    const p=adPark(2);p.env.scenario.objective={type:'guestsBy',guests:100,year:1};assert.equal(adPlan(p),null);
    p.env.scenario.objective={type:'guestsBy',guests:250,year:1};
    p.api.state.growthSamples=[{m:1.75,guests:20,admissions:20},{m:2.25,guests:100,admissions:100}];
    assert.equal(adPlan(p),null);
    p.env.scenario.objective={type:'none'};p.park.guests=2500;assert.equal(adPlan(p),null);
});
check('native restrictions, no-money, closed park, absent rides and rating protection stay enforced',()=>{
    for(const flags of [{forbidMarketingCampaigns:true},{noMoney:true},{open:false}]){
        const p=adPark(2,{flags});assert.equal(adPlan(p),null);
    }
    const p=adPark(2);
    p.env.scenario.objective={type:'guestsAndRating',guests:1200};p.park.rating=690;assert.equal(adPlan(p),null);
    p.park.rating=850;p.map.rides[0].status='closed';assert.equal(adPlan(p),null);
});
check('duration and budget use available cash rather than old shares; native one-week campaign and operating reserve',()=>{
    for(let profile=0;profile<3;profile++){
        const p=adPark(profile),e=p.env.__testEngines;p.api.state.research=false;
        const reserve=e.reserves.financeReserve(p.api.analyse());
        p.park.cash=reserve+500;
        const plan=adPlan(p);
        assert(plan,'urgent profile '+profile+' can afford one week');
        assert.equal(plan.args.duration,1);assert.equal(campaignCosts[plan.args.type],500);assert.equal(plan.limit,500);
        p.park.getMonthlyExpenditure=cat=>cat==='wages'?[0,-2400,0]:[0,0,0];
        assert.equal(adPlan(p),null,'projected operating loss protects reserve');
        p.park.getMonthlyExpenditure=()=>[0,0,0];p.park.cash=reserve+499;assert.equal(adPlan(p),null);
    }
});
check('urgent shortfall accounts for active campaigns rather than starting redundant ads',()=>{
    const p=adPark(2);
    p.env.scenario.objective={type:'guestsBy',guests:125,year:1};
    const e=p.env.__testEngines;
    e.marketing.observeMarketing({action:'parkmarketing',args:{type:0,item:0,duration:4},result:{error:0}});
    assert.equal(adPlan(p),null);
    // Expired campaign is not counted forever, and can be renewed later.
    p.dt.monthsElapsed=4;p.dt.monthProgress=0;
    p.env.scenario.objective={type:'guestsBy',guests:3000,year:1};
    const plan=adPlan(p);assert(plan);
    assert(!p.api.state.marketingLedger.active[0]);
    assert(p.api.state.marketingLedger.history[0].weak);
});
check('active ads already present in growth samples are not double-counted',()=>{
    const p=adPark(1),e=p.env.__testEngines;
    p.env.scenario.objective={type:'guestsBy',guests:900,year:1};
    e.marketing.observeMarketing({action:'parkmarketing',args:{type:0,item:0,duration:8},result:{error:0}});
    p.api.state.marketingLedger.active[0].startMonth=1;
    p.api.state.growthSamples=[{m:1.75,guests:50,admissions:50},{m:2.25,guests:100,admissions:100}];
    const plan=adPlan(p);
    assert(plan,'measured growth of 25/wk is below needed 35/wk; active effect was already included');
    assert.notEqual(plan.args.type,0);
});
check('native quote is revalidated against live budget and demand, and execution records a single campaign',()=>{
    const p=adPark(0),e=p.env.__testEngines,plan=adPlan(p);assert(plan);
    p.api.state.running=true;
    p.ctx.queryAction=(action,args,cb)=>cb({error:0,cost:campaignCosts[args.type]*args.duration});
    p.ctx.executeAction=(action,args,cb)=>{
        p.actions.push(['execute',action,clone(args)]);
        p.park.cash-=campaignCosts[args.type]*args.duration;
        p.fire('action.execute',{action,args,result:{error:0}});
        cb({error:0});
    };
    e.marketing.runMarketing(plan);assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='parkmarketing'));
    const led=p.api.state.marketingLedger;
    assert.equal(led.spend[p.dt.monthsElapsed],campaignCosts[plan.args.type]*plan.args.duration,'event + callback not double counted');
    const q=adPark(2),f=q.env.__testEngines,next=adPlan(q);q.api.state.running=true;
    q.ctx.queryAction=(action,args,cb)=>{q.park.cash=f.reserves.financeReserve(q.api.analyse());cb({error:0,cost:campaignCosts[args.type]*args.duration});};
    f.marketing.runMarketing(next);assert(!q.actions.some(a=>a[0]==='execute'));
    const z=adPark(1),g=z.env.__testEngines,last=adPlan(z);z.api.state.running=true;z.api.state.dry=true;
    z.ctx.queryAction=(action,args,cb)=>cb({error:0,cost:campaignCosts[args.type]*args.duration});
    g.marketing.runMarketing(last);assert(!z.actions.some(a=>a[0]==='execute'));
});

check('campaign preferences respond to actual ticket prices and shop availability without profile quotas',()=>{
    const p=adPark(1);
    // Without an entrance fee, paid ride or eligible stall, only ordinary
    // park/ride advertisements are sensible/applicable.
    p.flags.freeParkEntry=true;p.flags.unlockAllPrices=false;p.park.entranceFee=0;
    p.map.rides[0].price=[0];p.map.rides[1].status='closed';
    const types=[];
    for(let i=0;i<3;i++){const a=adPlan(p);if(!a)break;types.push(a.args.type);acceptAd(p,a);}
    assert.deepEqual(types.slice().sort(),[4,5]);
    assert(!adPlan(p));
    const q=adPark(2);q.env.scenario.objective={type:'none'};
    q.park.suggestedGuestMaximum=350;
    assert(adPlan(q),'non-scenario growth can justify an economical ad');
    q.park.guests=350;assert(!adPlan(q),'capacity reached');
});
check('unexpectedly higher native marketing price is not executed even when cash is available',()=>{
    const p=adPark(2),e=p.env.__testEngines,plan=adPlan(p);
    assert(plan);p.api.state.running=true;
    p.ctx.queryAction=(action,args,cb)=>cb({error:0,cost:plan.estimatedCost+1});
    e.marketing.runMarketing(plan);assert(!p.actions.some(a=>a[0]==='execute'));
});
// v0.22.5 adaptive construction: advice, not a calendar gate.
function targetPark(profile, crowded){
    const p=sandbox(testBuild,{park:{guests:crowded?950:100,suggestedGuestMaximum:1000,bankLoan:0},
        rides:Array.from({length:5},(_,i)=>({id:i,type:21+i,classification:'ride',status:'open',stations:[{queueTime:crowded?15:0}]}))});
    p.plugin.main();p.api.restorePark();p.api.state.profile=profile;
    p.env.scenario.objective=crowded?{type:'guestsBy',guests:2500,year:1}:{type:'none'};
    return p;
}
const ordinaryRide={construction:true,kind:{flat:true,cat:'gentle'},priority:3,score:100};
check('busy park exceeds every style target, including ten or more rides in Aggressive',()=>{
    for(let i=0;i<3;i++){
        const p=targetPark(i,true),e=p.env.__testEngines;
        p.api.state.attempts={2:12};
        const a=e.rideQuota.constructionAdvice(e.parkAnalysis.analyse(),ordinaryRide);
        assert(a.target>a.base);assert(a.recommend,JSON.stringify(a));assert(a.scoreDelta>=0);
    }
});
check('quiet well supplied park can defer before reaching target; essential service and reserved construction remain eligible',()=>{
    for(let i=0;i<3;i++){
        const p=targetPark(i,false),e=p.env.__testEngines,s=e.parkAnalysis.analyse();
        const a=e.rideQuota.constructionAdvice(s,ordinaryRide);
        assert(!a.recommend,JSON.stringify(a));assert(a.target<a.base);
        assert(e.rideQuota.constructionAdvice(s,{...ordinaryRide,kind:{flat:false,cat:'shop'}}).recommend);
        assert(e.rideQuota.constructionAdvice(s,{...ordinaryRide,priority:7}).recommend);
        assert(e.rideQuota.constructionAdvice(s,{...ordinaryRide,expansionProject:{}}).recommend);
        assert(!e.rideQuota.constructionAdvice(s,{landPurchase:true,project:{item:{kind:ordinaryRide.kind}}}).recommend);
    }
});
check('planner and native construction can proceed beyond calendar target; failed construction refunds only its own creation',()=>{
    const p=sandbox(testBuild,{rejectAction:'trackplace'}),plan=mockConstruction(p);
    for(let i=0;i<10;i++)assert(p.api.consumeAttempt({cat:'gentle'}));
    p.api.state.dry=true;
    const over=p.api.constructionPlan(p.api.analyse(),null);
    assert(over&&over.construction&&over.kind.flat,p.api.state.buildNote);
    p.api.state.dry=false;p.api.runConstruction(plan);
    for(let i=0;i<100 && p.api.buildContinuation;i++){const fn=p.api.buildContinuation;p.api.buildContinuation=null;fn();}
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='ridecreate'));
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='ridedemolish'));
    assert.equal(p.api.quota(p.dt.monthsElapsed,2).used,10);
});
check('rating and operating capacity decrease investment appetite; no-money parks keep flexible targets',()=>{
    const p=targetPark(2,false),e=p.env.__testEngines;
    let s=e.parkAnalysis.analyse(),before=e.rideQuota.constructionAdvice(s,ordinaryRide);
    p.park.cash=1;p.map.rides[0].status='testing';p.map.rides[1].status='testing';p.park.rating=350;
    let after=e.rideQuota.constructionAdvice(e.parkAnalysis.analyse(),ordinaryRide);
    assert(after.pressure<before.pressure);assert(!after.recommend);
    p.flags.noMoney=true;
    let unlimited=e.rideQuota.constructionAdvice(e.parkAnalysis.analyse(),ordinaryRide);
    assert(unlimited.pressure>after.pressure);
});
check('above target still respects native cost quote and original construction month accounting',()=>{
    const p=sandbox(testBuild),plan=mockConstruction(p);
    for(let i=0;i<10;i++)p.api.consumeAttempt(plan.kind);
    const query=p.ctx.queryAction;
    p.ctx.queryAction=(action,args,cb)=>action==='ridecreate'?cb({error:0,cost:plan.budget+1}):query(action,args,cb);
    p.api.runConstruction(plan);
    for(let i=0;i<100 && p.api.buildContinuation;i++){const fn=p.api.buildContinuation;p.api.buildContinuation=null;fn();}
    assert(!p.actions.some(a=>a[0]==='execute'&&a[1]==='ridecreate'));
    assert.equal(p.api.quota(2,2).used,10);
    p.dt.monthsElapsed=3;p.api.consumeAttempt(plan.kind);
    assert(p.api.refundAttempt(2,null,4,plan.kind));
    assert.equal(p.api.quota(3,2).used,1);
    assert.equal(p.api.quota(3,1).used,10);
});
// v0.22.6: native incident hooks, exact track changes, recovery, prevention and ads.
const incidentKey='autonomousParkAI.incidents.v1',lessonKey='autonomousParkAI.recoveryLessons.v1';
function incidentPark(opts={}){
    const type=opts.endpoint?42:15;
    const r={id:70,type,name:'Big Dipper',classification:'ride',status:opts.endpoint?'testing':'open',buildDate:2,mode:35,
        object:{identifier:'test.coaster'},flags:2,breakdown:'none',inspectionInterval:2,reliability:95,downtime:0,popularity:80,
        excitement:750,intensity:650,nausea:350,guestCount:0,isEmpty:true,totalCustomers:1000,price:[150],vehicles:[999],
        stations:[{start:{x:8*32,y:8*32,z:16},length:1,queueTime:0}]};
    const p=sandbox(testBuild,{size:35,rides:[r],flags:{freeParkEntry:false,unlockAllPrices:true},park:{cash:800000,bankLoan:0,entranceFee:400,guests:500,suggestedGuestMaximum:1000}});
    p.env.scenario.objective={type:'guestsBy',guests:500,year:2};
    const rows=opts.endpoint?[{x:8*32,y:8*32,z:16,direction:0,type:1},{x:7*32,y:8*32,z:48,direction:0,type:125}]:
        [{x:8*32,y:8*32,z:16,direction:0,type:1},{x:7*32,y:8*32,z:16,direction:0,type:16},{x:6*32,y:8*32,z:16,direction:0,type:16},{x:5*32,y:8*32,z:16,direction:0,type:0}];
    const car={id:999,ride:r.id,status:'travelling',velocity:5000,isCrashed:false,trackLocation:{...rows[rows.length-1],trackType:rows[rows.length-1].type}};
    p.map.getEntity=id=>id===999?car:null;
    const descriptor=t=>({type:t,beginDirection:0,endDirection:0,beginBank:0,endBank:0,beginSlope:t===125?90:0,endSlope:t===125?90:0,beginZ:0,endZ:t===125?32:0,endX:0,endY:0,elements:[{x:0,y:0,z:0}],allowsChainLift:true});
    p.ctx.getTrackSegment=descriptor;
    function put(t){p.setTile(t.x/32,t.y/32,t.type===null?[]:[{type:'track',baseZ:t.z,clearanceZ:t.z+16,ride:r.id,trackType:t.type,direction:t.direction,isGhost:false,sequence:0,hasChainLift:false,hasCableLift:false,isInverted:false,colourScheme:0,seatRotation:4}]);}
    rows.forEach(put);
    p.map.getTrackIterator=(pos,idx)=>{
        let i=rows.findIndex(t=>t.x===pos.x&&t.y===pos.y&&t.type!==null);
        if(i<0)return null;
        return {get position(){return rows[i];},get segment(){return {type:rows[i].type};},next(){if(i===rows.length-1){if(opts.endpoint)return false;i=0;return true;}i++;return true;}};
    };
    const q0=p.ctx.queryAction,ex0=p.ctx.executeAction;
    p.ctx.queryAction=(act,args,cb)=>{if(act==='trackplace'&&opts.rejectBrake&&args.trackType===99){p.actions.push(['query',act,clone(args)]);return cb({error:1,errorMessage:'mock brake blocked'});}q0(act,args,cb);};
    p.ctx.executeAction=(act,args,cb)=>{
        if(['ridesetstatus','ridesetsetting','trackremove','trackplace','parkmarketing'].includes(act)){
            p.actions.push(['execute',act,clone(args)]);
            if(act==='ridesetstatus'){
                if(args.status===0&&r.status==='closed'){r.flags&=~(1<<10);car.isCrashed=false;car.status='waiting_for_passengers';car.velocity=0;}
                r.status=['closed','open','testing'][args.status];if(args.status===2){r.flags&=~2;r.excitement=r.intensity=r.nausea=0;car.isCrashed=false;}
            }
            if(act==='ridesetsetting')r.inspectionInterval=args.value;
            if(act==='trackremove'||act==='trackplace'){
                let t=rows.find(t=>t.x===args.x&&t.y===args.y&&t.z===args.z);
                if(!t&&act==='trackplace'){t={x:args.x,y:args.y,z:args.z,direction:args.direction,type:args.trackType};rows.push(t);}
                else if(t)t.type=act==='trackremove'?null:args.trackType;
                if(t)put(t);
            }
            if(act==='parkmarketing')p.park.cash-=2000;
            return cb({error:0,cost:0});
        }
        ex0(act,args,cb);
    };
    p.plugin.main();p.api.restorePark();p.api.state.running=true;const e=p.env.__testEngines;
    if(opts.endpoint){
        const site={origin:{x:8,y:8},dir:0,en:{x:8,y:7},ex:{x:8,y:9},design:{signature:'short-spike',openTrack:true,operatingMode:35,frontCount:2,
            steps:rows.map(t=>({x:t.x/32-8,y:t.y/32-8,z:t.z-16,dir:0,type:t.type,lift:false,parts:[{x:t.x/32-8,y:t.y/32-8,z:t.z-16}]})),foot:[],hill:1,height:64,inversions:0}};
        p.setTile(8,7,[{type:'entrance',baseZ:16,ride:r.id,direction:0,isGhost:false}]);
        p.setTile(8,9,[{type:'entrance',baseZ:16,ride:r.id,direction:0,isGhost:false}]);
        e.assetOwnership.recordRide({kind:{type:42,cat:'rollercoaster',tracked:true,advanced:true},site,z:16},r.id,4000,2,null);
        assert(e.assetOwnership.stillOwned(p.api.state.ownedRides[r.id],r),e.assetOwnership.ownershipIssue(p.api.state.ownedRides[r.id],r));
    }
    function fireCrash(breakdown){
        e.incidentRecovery.poll();
        if(breakdown){p.fire('ride.breakdown',{rideId:r.id,breakdownReason:breakdown});r.breakdown=breakdown;r.flags|=1<<7;}
        r.flags|=1<<10;car.isCrashed=true;car.status='crashed';p.fire('vehicle.crash',{id:999,crashIntoType:opts.endpoint?'land':'another_vehicle'});
    }
    function step(op){const plan=e.incidentRecovery.plan();assert(plan&&plan.op===op,JSON.stringify(plan)+' '+JSON.stringify(p.parkStorage[incidentKey]));e.incidentRecovery.run(plan);return plan;}
    function clearNativeDefect(){r.breakdown='none';r.flags&=~(1<<7);}
    function finishTest(){
        step('test');p.dt.ticksElapsed+=180;assert(!e.incidentRecovery.plan(),'old/no ratings must not open');
        r.excitement=780;r.intensity=650;r.nausea=350;r.flags|=2;p.dt.ticksElapsed+=180;step('open');
    }
    return {p,e,r,rows,car,fireCrash,step,clearNativeDefect,finishTest};
}
check('technical crash of scenario ride: wait for mechanic, verify approach brake, retest, recover, advertise without blacklisting original',()=>{
    const f=incidentPark(),{p,e,r,rows}=f;f.fireCrash('brakes_failure');
    const before=p.parkStorage[incidentKey].rides[r.id];assert.equal(before.cause,'technical');assert.equal(before.phase,'open');
    assert(e.incidentRecovery.holds(r.id));assert(!e.incidentRecovery.advertAllowed(r));assert(!e.marketing.marketingPlan(e.parkAnalysis.analyse()));
    f.step('close');assert(!e.incidentRecovery.plan(),'native mechanic must repair before editing');f.clearNativeDefect();f.step('reset');
    f.step('edit');assert.equal(rows[3].type,99);assert(!p.api.state.ownedRides[r.id],'scenario remains unowned');
    assert(!p.parkStorage[incidentKey].rides[r.id].journal);
    f.finishTest();assert.equal(r.status,'open');assert(!e.incidentRecovery.holds(r.id));assert.equal(p.sharedStorage[lessonKey].lessons[0].cause,'technical');
    assert.equal(e.incidentRecovery.heightBias(r.type,r.mode),0);assert(!p.actions.some(a=>a[1]==='ridedemolish'));
    r.popularity=5;p.dt.ticksElapsed+=320;
    const ad=e.marketing.marketingPlan(e.parkAnalysis.analyse());assert(ad&&ad.recoveryRide===r.id,JSON.stringify(ad));
    e.marketing.runMarketing(ad);assert(p.parkStorage[incidentKey].rides[r.id].promotionUsed);assert(!e.marketing.marketingPlan(e.parkAnalysis.analyse()));
});
check('brake native placement rejection restores original straight and retains the ride',()=>{
    const f=incidentPark({rejectBrake:true}),{p,e,r,rows}=f;f.fireCrash('brakes_failure');f.step('close');f.clearNativeDefect();f.step('reset');f.step('edit');
    assert.equal(rows[3].type,0);assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='trackplace'&&a[2].trackType===0));
    assert(!p.parkStorage[incidentKey].rides[r.id].journal);assert(e.incidentRecovery.holds(r.id));assert(!p.actions.some(a=>a[1]==='ridedemolish'));
});
check('short open-track endpoint collision: keep and extend AI ride, verify fresh retest and learn a height preference',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r,rows}=f;f.fireCrash(null);
    const x=p.parkStorage[incidentKey].rides[r.id];assert.equal(x.cause,'endpoint');assert.equal(x.phase,'testing');
    f.step('close');f.step('reset');f.step('edit');
    assert.equal(rows.length,3);assert.equal(rows[2].type,125);assert.equal(p.api.state.ownedRides[r.id].design.steps.length,3);
    assert(e.assetOwnership.stillOwned(p.api.state.ownedRides[r.id],r));f.finishTest();
    assert.equal(e.incidentRecovery.heightBias(r.type,r.mode),1);
    assert.equal(p.sharedStorage[lessonKey].lessons[0].solution,'extend ascending endpoint');
    assert(!p.actions.some(a=>a[1]==='ridedemolish'));
    const fresh=incidentPark({endpoint:true});Object.assign(fresh.p.sharedStorage,clone(p.sharedStorage));assert.equal(fresh.e.incidentRecovery.heightBias(r.type,r.mode),1);
});
check('unknown incident protects existing asset, no automatic learning, native edit, or promotion; saved incident survives reload',()=>{
    const f=incidentPark(),{p,e,r}=f;f.fireCrash(null);f.step('close');f.step('reset');assert(!e.incidentRecovery.plan());
    assert.equal(p.parkStorage[incidentKey].rides[r.id].stage,'manual');assert(e.incidentRecovery.holds(r.id));assert(!p.sharedStorage[lessonKey]);
    const q=incidentPark();Object.assign(q.p.parkStorage,clone(p.parkStorage));q.e.incidentRecovery.reset();assert(q.e.incidentRecovery.holds(r.id));assert(!q.e.incidentRecovery.advertAllowed(q.r));
    q.r.buildDate++;assert(!q.e.incidentRecovery.holds(q.r.id),'unrelated reused ID must not inherit crash');
});
check('preventive inspections respond to measured risk; staffing increases with actual fault backlog',()=>{
    const f=incidentPark(),{p,e,r}=f;r.reliability=55;r.downtime=30;
    const plan=e.preventiveMaintenance.plan();assert(plan&&plan.args.setting===5&&plan.args.value===0);e.preventiveMaintenance.run(plan);assert.equal(r.inspectionInterval,0);
    for(let i=0;i<5;i++)p.map.rides.push({...r,id:80+i,flags:1<<7,breakdown:'brakes_failure'});
    assert(e.preventiveMaintenance.mechanicTarget(e.parkAnalysis.analyse(),1)>=5);
});
check('crash status hook deduplicates cars, dry mode avoids observation, stop cancels pending recovery query',()=>{
    const f=incidentPark(),{p,e,r}=f;p.api.state.dry=true;f.fireCrash('brakes_failure');assert(!p.parkStorage[incidentKey]);p.api.state.dry=false;
    f.fireCrash('brakes_failure');const one=clone(p.parkStorage[incidentKey].rides[r.id]);p.fire('vehicle.crash',{id:999,crashIntoType:'another_vehicle'});assert.deepEqual(p.parkStorage[incidentKey].rides[r.id],one);
    const plan=e.incidentRecovery.plan();assert.equal(plan.op,'close');let cb;p.ctx.queryAction=(_a,_b,fn)=>{cb=fn;};e.incidentRecovery.run(plan);p.api.stop('Stop recovery');cb({error:0,cost:0});
    assert(!p.actions.some(a=>a[0]==='execute'&&a[1]==='ridesetstatus'));assert(!p.api.state.busy);
});
check('protected scenario track is not modified; native repair/retest retains it and no cheat is called',()=>{
    const f=incidentPark(),{p,e,r,rows}=f;r.flags|=1<<15;
    f.fireCrash('brakes_failure');f.step('close');f.clearNativeDefect();f.step('reset');f.finishTest();
    assert.equal(rows[3].type,0);assert(!p.actions.some(a=>['trackremove','trackplace','cheatset','ridedemolish'].includes(a[1])));assert.equal(r.status,'open');
});
check('interrupted track replacement persists a manual-inspection journal; no unsafe continuation after stop or reload',()=>{
    const f=incidentPark(),{p,e,r}=f;f.fireCrash('brakes_failure');f.step('close');f.clearNativeDefect();f.step('reset');
    let cb;const q0=p.ctx.queryAction;p.ctx.queryAction=(act,args,fn)=>act==='trackplace'?cb=fn:q0(act,args,fn);
    const plan=e.incidentRecovery.plan();assert.equal(plan.op,'edit');e.incidentRecovery.run(plan);assert(p.parkStorage[incidentKey].rides[r.id].journal);
    p.api.stop('Stop between remove and replace');cb({error:0,cost:0});
    assert(!p.actions.some(a=>a[0]==='execute'&&a[1]==='trackplace'));assert(!p.api.state.busy);
    const q=incidentPark();Object.assign(q.p.parkStorage,clone(p.parkStorage));q.e.incidentRecovery.reset();
    assert(!q.e.incidentRecovery.plan());assert.equal(q.p.parkStorage[incidentKey].rides[r.id].stage,'manual');
});
check('polling detects a crash after a missed vehicle hook and suppresses existing auto-review plans',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r,car}=f;e.incidentRecovery.poll();p.dt.ticksElapsed+=16;
    r.flags|=1<<10;car.isCrashed=true;car.status='crashed';e.incidentRecovery.poll();
    assert(e.incidentRecovery.holds(r.id));assert.equal(p.parkStorage[incidentKey].rides[r.id].cause,'endpoint');
    const a=p.api.state.ownedRides[r.id];a.retire=true;
    e.maintenanceExecutor.runMaintenance({maintenance:true,asset:a,action:'ridedemolish',args:{ride:r.id,modifyType:0}});
    assert(!p.actions.some(a=>a[1]==='ridedemolish'));
});



// v0.22.7: adaptive capacity, checked station surgery, player before/after lessons.
function renovationPark(opts={}){
    const r={id:71,type:15,name:'Renovation Dipper',classification:'ride',status:'closed',buildDate:2,mode:0,object:{identifier:'test.wood'},
        flags:2,breakdown:'none',excitement:750,intensity:650,nausea:350,guestCount:0,isEmpty:true,popularity:80,rideTime:100,reliability:95,totalCustomers:900,vehicles:[991],
        stations:[{start:{x:11*32,y:12*32,z:16},length:2,entrance:{x:12*32,y:11*32,z:16,direction:1},exit:{x:11*32,y:13*32,z:16,direction:3},queueTime:12}]};
    const p=sandbox(testBuild,{size:35,rides:[r],park:{cash:800000,bankLoan:0,guests:750}}), e=p.env.__testEngines;
    const rows=[[12,12,2],[11,12,1],[10,12,0],[9,12,16],[9,13,16],[10,14,16],[11,14,16],[12,14,16],[13,13,16]].map(([x,y,type])=>({x:x*32,y:y*32,z:16,direction:0,type}));
    const pathTiles=new Map(), dirs=[[-1,0],[0,1],[1,0],[0,-1]], portalTiles=new Map();
    const id=(x,y)=>x+','+y;
    function putTrack(t){p.setTile(t.x/32,t.y/32,t.type==null?[]:[{type:'track',baseZ:16,clearanceZ:32,ride:r.id,trackType:t.type,direction:0,station:[1,2,3].includes(t.type)?0:null,isGhost:false,sequence:0,hasChainLift:false,hasCableLift:false,isInverted:false,colourScheme:0,seatRotation:4}]);}
    function putPath(x,y,queue){pathTiles.set(id(x,y),{x,y,type:'footpath',baseZ:16,clearanceZ:32,edges:0,slopeDirection:null,isQueue:queue,isGhost:false,isWide:false,addition:null,object:null,surfaceObject:queue?1:0,railingsObject:0,ride:queue?r.id:null,station:queue?0:null});}
    function putPortal(loc,exit){portalTiles.set(id(loc.x/32,loc.y/32),{x:loc.x/32,y:loc.y/32,type:'entrance',baseZ:16,clearanceZ:32,direction:loc.direction,ride:r.id,station:0,isExit:exit,isGhost:false});}
    function render(){
        pathTiles.forEach(t=>{t.edges=0;dirs.forEach(([dx,dy],d)=>{
            let q=id(t.x+dx,t.y+dy),por=portalTiles.get(q);
            if(pathTiles.has(q)||por&&por.direction===d)t.edges|=(1<<d);
            // entrance direction points toward station, so it equals the direction
            // from the access pad to the entrance.
        });p.setTile(t.x,t.y,[t]);});
        portalTiles.forEach(t=>p.setTile(t.x,t.y,[t]));rows.forEach(putTrack);
    }
    for(let y=10;y>=8;y--)putPath(12,y,true);putPath(12,7,false);putPath(12,6,false);
    putPath(11,14,false); // overwritten by fake curve below; use a clear exit pad
    // Keep curve tile and exit pad separate in the mock native circuit.
    rows[6].x=16*32;rows[6].y=14*32;
    putPath(11,15,false);
    putPortal(r.stations[0].entrance,false);putPortal(r.stations[0].exit,true);
    render();
    p.map.getEntity=id=>id===991?{id:991,ride:r.id,numSeats:24,nextCarOnTrain:null}:id===992?{id:992,ride:r.id,numSeats:18,nextCarOnTrain:null}:null;
    p.ctx.getTrackSegment=t=>({type:t,beginDirection:0,endDirection:0,beginBank:0,endBank:0,beginSlope:0,endSlope:0,beginZ:0,endZ:0,endX:0,endY:0,elements:[{x:0,y:0,z:0}],allowsChainLift:true});
    p.map.getTrackIterator=(loc)=>{let i=rows.findIndex(t=>t.x===loc.x&&t.y===loc.y&&t.type!=null);if(i<0)return null;return {get position(){return rows[i];},get segment(){return {type:rows[i].type};},next(){i=(i+1)%rows.length;return rows[i].type!=null;}};};
    let failed=false;const q0=p.ctx.queryAction;
    p.ctx.queryAction=(act,args,cb)=>{if(!failed&&opts.reject===act&&(!opts.rejectType||args.trackType===opts.rejectType)){failed=true;p.actions.push(['query',act,clone(args)]);return cb({error:1,cost:0});}q0(act,args,cb);};
    p.ctx.executeAction=(act,args,cb)=>{
        p.actions.push(['execute',act,clone(args)]);
        if(act==='trackremove'||act==='trackplace'){
            let t=rows.find(t=>t.x===args.x&&t.y===args.y);assert(t);t.type=act==='trackremove'?null:args.trackType;
            const st=rows.filter(t=>[1,2,3].includes(t.type));r.stations[0].length=st.length;
            r.stations[0].start={x:st[st.length-1].x,y:st[st.length-1].y,z:16};
        }
        if(act==='rideentranceexitremove'){portalTiles.delete(id(args.x/32,args.y/32));p.setTile(args.x/32,args.y/32,[]);r.stations[0][args.isExit?'exit':'entrance']=null;}
        if(act==='rideentranceexitplace'){const loc={x:args.x,y:args.y,z:16,direction:args.direction};r.stations[0][args.isExit?'exit':'entrance']=loc;putPortal(loc,args.isExit);}
        if(act==='footpathremove'){pathTiles.delete(id(args.x/32,args.y/32));p.setTile(args.x/32,args.y/32,[]);}
        if(act==='footpathplace')putPath(args.x/32,args.y/32,!!(args.constructFlags&1));
        render();cb({error:0,cost:0});
    };
    p.plugin.main();p.api.restorePark();p.api.state.running=true;
    return {p,e,r,rows,pathTiles,putPath,render};
}
check('station move replaces first station with brake and next straight with station, preserves ride and both access connections',()=>{
    const {p,e,r,rows}=renovationPark();r.vehicles=[];
    const before=e.stationRelocation.canonical(e.rideImprovement.circuit(r));
    const x={name:r.name,id:r.id,identity:e.incidentRecovery.identity(r),breakdown:'brakes_failure',stage:'pending'};
    assert(!e.rideImprovement.candidate(x,r),'no compatible straight before station');
    const plan=e.stationRelocation.candidate(x,r);assert(plan,'shift plan unavailable');
    assert.equal(plan.pads.length,1);assert.equal(plan.ports[0].move,true);assert.equal(plan.ports[1].move,false);
    let result;e.stationRelocation.run(x,r,plan,()=>true,()=>true,(ok,msg)=>{result={ok,msg};});
    assert(result&&result.ok,JSON.stringify(result));assert.equal(rows[0].type,99);assert.equal(rows[2].type,1);
    assert.equal(r.stations[0].length,2);assert.equal(r.stations[0].entrance.x,11*32);assert.equal(e.adaptiveQueue.inspect(r,0).chain.length,4);
    assert(!x.journal);assert.notEqual(e.stationRelocation.canonical(e.rideImprovement.circuit(r)),before);
    assert(!p.api.state.ownedRides[r.id]);assert(!p.actions.some(a=>a[1]==='ridedemolish'));
});
check('crash recovery dispatches station relocation and retains incident identity after native station start changes',()=>{
    const {p,e,r,rows}=renovationPark();r.vehicles=[];
    p.parkStorage[incidentKey]={schema:1,rides:{[r.id]:{id:r.id,name:r.name,identity:e.incidentRecovery.identity(r),type:r.type,tick:100,retry:0,cause:'technical',breakdown:'brakes_failure',stage:'pending',attempts:0}},breakdowns:{}};
    e.incidentRecovery.reset();const plan=e.incidentRecovery.plan();assert(plan&&plan.op==='edit'&&plan.edit.kind==='shift station for approach brake',JSON.stringify(plan));
    e.incidentRecovery.run(plan);const x=p.parkStorage[incidentKey].rides[r.id];
    assert(x.edited&&!x.journal,JSON.stringify(x));assert.equal(x.identity,e.incidentRecovery.identity(r));assert.equal(rows[0].type,99);assert(e.incidentRecovery.holds(r.id));
    const next=e.incidentRecovery.plan();assert(next&&next.op==='test');
});
check('station relocation rejected brake placement reverses completed operations and restores native portals',()=>{
    const {p,e,r,rows}=renovationPark({reject:'trackplace',rejectType:99});r.vehicles=[];
    const before=e.stationRelocation.canonical(e.rideImprovement.circuit(r)),x={name:r.name,id:r.id,identity:e.incidentRecovery.identity(r),breakdown:'brakes_failure',stage:'pending'};
    const plan=e.stationRelocation.candidate(x,r);assert(plan);
    let result;e.stationRelocation.run(x,r,plan,()=>true,()=>true,(ok,msg)=>{result={ok,msg};});
    assert(result&&!result.ok,JSON.stringify(result));assert(!x.journal,JSON.stringify(result));assert.equal(e.stationRelocation.canonical(e.rideImprovement.circuit(r)),before);
    assert.equal(r.stations[0].entrance.x,12*32);assert.equal(e.adaptiveQueue.inspect(r,0).chain.length,3);assert.equal(rows[2].type,0);
});
check('capacity-aware queues learn native seats and grow safely without touching junctions',()=>{
    const {p,e,r,pathTiles}=renovationPark();r.status='open';r.vehicles=[991,992];
    let q=e.adaptiveQueue.inspect(r,0);assert(q);const t=e.adaptiveQueue.target(r,0,q.chain);assert.equal(t.capacity.perTrain,24);assert.equal(t.capacity.total,42);assert(t.tiles>q.chain.length);
    assert(e.adaptiveQueue.initialTarget({tracked:true,type:15},3000,null)>8);
    const plan=e.adaptiveQueue.plan();assert(plan&&plan.grow,JSON.stringify(plan));e.adaptiveQueue.run(plan);
    assert.equal(e.adaptiveQueue.inspect(r,0).chain.length,4);assert(pathTiles.get('12,7').isQueue);assert(!p.parkStorage['autonomousParkAI.queueEdit.v1']);
    p.dt.ticksElapsed+=512;const detour=e.adaptiveQueue.plan();assert(detour&&detour.detour,'use spare land instead of editing the remaining normal path');e.adaptiveQueue.run(detour);assert.equal(e.adaptiveQueue.inspect(r,0).chain.length,6);
});
check('quiet ride shrinks only after repeated low queue demand, preserving normal access',()=>{
    const {p,e,r,pathTiles}=renovationPark();r.status='open';r.popularity=5;r.stations[0].queueTime=0;
    p.map.getEntity=id=>id===991?{id,ride:r.id,numSeats:8,nextCarOnTrain:null}:null;
    for(let i=0;i<3;i++){p.dt.ticksElapsed+=512;assert(!e.adaptiveQueue.plan());}
    p.dt.ticksElapsed+=512;const plan=e.adaptiveQueue.plan();assert(plan&&!plan.grow);e.adaptiveQueue.run(plan);assert.equal(e.adaptiveQueue.inspect(r,0).chain.length,2);assert(!pathTiles.get('12,8').isQueue);
});
check('player renovation observes trackremove without ride argument, waits for fresh ratings, saves global comparison across map changes',()=>{
    const {p,e,r,rows,render}=renovationPark();p.api.state.running=false;
    const event={action:'trackremove',args:{x:rows[2].x,y:rows[2].y,z:16,direction:0,trackType:0,sequence:0},result:{error:0}};
    p.fire('action.query',event);rows[2].type=99;render();p.fire('action.execute',event);r.status='open';p.dt.ticksElapsed+=100;
    e.renovationLearning.pump();assert(!p.sharedStorage['autonomousParkAI.renovationLessons.v1']);
    r.excitement=795;p.fire('ride.ratings.calculate',{rideId:r.id,excitement:795,intensity:650,nausea:350});e.renovationLearning.pump();
    const lessons=p.sharedStorage['autonomousParkAI.renovationLessons.v1'].lessons;assert.equal(lessons.length,1);assert.equal(lessons[0].brakesAdded,1);assert.equal(lessons[0].ratingDelta[0],45);
    p.fire('map.change');assert(p.sharedStorage['autonomousParkAI.renovationLessons.v1'].lessons.length===1);
});


// v0.22.13: native two-direction traversal, tested-only comparisons, role migration.
function shuttleTraining(opts={}){
    const r={id:81,type:15,name:'Remarkable',classification:'ride',status:'testing',buildDate:3,mode:opts.mode===undefined?4:opts.mode,
        object:{identifier:'test.loop'},flags:2,breakdown:'none',excitement:525,intensity:631,nausea:280,rideTime:44,reliability:95,popularity:0,totalCustomers:0,vehicles:[],
        stations:[{start:{x:12*32,y:12*32,z:16},length:2,entrance:{x:12*32,y:11*32,z:16,direction:1},exit:{x:11*32,y:11*32,z:16,direction:1},queueTime:0}]};
    const p=sandbox(testBuild,{size:35,rides:[r]}),e=p.env.__testEngines;
    // The station is deliberately in the MIDDLE of an open track.
    const rows=[5,4,0,2,1,0,4,5,6].map((type,i)=>({x:(8+i)*32,y:12*32,z:16,direction:2,type}));
    function render(){rows.forEach(t=>p.setTile(t.x/32,t.y/32,t.type==null?[]:[{type:'track',baseZ:16,clearanceZ:32,ride:r.id,trackType:t.type,direction:2,station:[1,2,3].includes(t.type)?0:null,isGhost:false,sequence:0,hasChainLift:false,brakeBoosterSpeed:t.type===100?16:0}]));}
    p.ctx.getTrackSegment=t=>({type:t,beginDirection:0,endDirection:0,beginBank:0,endBank:0,beginSlope:0,endSlope:0,beginZ:0,endZ:0,endX:0,endY:0,elements:[{x:0,y:0,z:0}],allowsChainLift:true});
    p.map.getTrackIterator=(loc)=>{let i=rows.findIndex(t=>t.x===loc.x&&t.y===loc.y&&t.type!=null);if(i<0)return null;return {get position(){return rows[i];},get segment(){return {type:rows[i].type};},next(){if(i===rows.length-1||rows[i+1].type==null)return false;i++;return true;},previous(){if(i===0||rows[i-1].type==null)return false;i--;return true;}};};
    render();p.plugin.main();p.api.restorePark();p.api.state.running=false;return {p,e,r,rows,render};
}
check('tested shuttle observer captures front AND rear endpoints with native order and distinct mode-aware global layout',()=>{
    const {p,e,r,rows}=shuttleTraining();
    const j=e.nativeTrackReader.read(r);assert(j&&j.openTrack);equal(j.steps.map(t=>t.type),rows.map(t=>t.type));
    const signature=e.globalMemory.layoutKey(r.type,e.nativeTrackReader.design(j,r));assert(signature);
    const copy={...r,mode:35};assert.notEqual(signature,e.globalMemory.layoutKey(r.type,e.nativeTrackReader.design(j,copy)));
    e.trackObserver.pump();assert(p.sharedStorage[key].layouts[signature],'global observer failed to learn measured open layout');
    assert.equal(p.actions.length,0);assert.equal(Object.keys(p.api.state.ownedRides).length,0);
});
check('open reader does not mistake a broken continuous circuit or untested open track for verified evidence',()=>{
    let f=shuttleTraining({mode:1});assert(!f.e.nativeTrackReader.read(f.r));f.e.trackObserver.pump();assert(!f.p.sharedStorage[key]);
    f=shuttleTraining();f.r.flags=0;assert(!f.e.nativeTrackReader.read(f.r));f.e.trackObserver.pump();assert(!f.p.sharedStorage[key]);
    f=shuttleTraining();const it=f.p.map.getTrackIterator;f.p.map.getTrackIterator=(...args)=>{const a=it(...args);if(a)delete a.previous;return a;};assert(!f.e.nativeTrackReader.read(f.r),'must not guess rear topology');
});
check('test-only shuttle renovation remembers baseline before immediate closure, rejects ghost previews, records booster with fresh second test',()=>{
    const {p,e,r,rows,render}=shuttleTraining();
    const close={action:'ridesetstatus',args:{ride:r.id,status:0},result:{error:0}};
    p.fire('action.query',close);assert(p.parkStorage['autonomousParkAI.renovationObservations.v1'].baselines[r.id]);
    const oldTrack=e.nativeTrackReader.canonical(e.nativeTrackReader.read(r));
    r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;p.fire('action.execute',close);
    const remove={action:'trackremove',args:{x:rows[5].x,y:rows[5].y,z:16,direction:2,trackType:0,sequence:0},result:{error:0}};
    p.fire('action.query',{...remove,isClientOnly:true});p.fire('action.execute',{...remove,isClientOnly:true});
    assert(!p.parkStorage['autonomousParkAI.renovationObservations.v1'].pending[r.id]);
    p.fire('action.query',remove);rows[5].type=null;render();p.fire('action.execute',remove);
    const place={action:'trackplace',args:{x:rows[5].x,y:rows[5].y,z:16,ride:r.id,direction:2,trackType:100},result:{error:0}};
    p.fire('action.query',place);rows[5].type=100;render();p.fire('action.execute',place);
    r.status='testing';r.excitement=530;r.intensity=640;r.nausea=290;p.dt.ticksElapsed+=100;e.renovationLearning.pump();
    assert(!p.sharedStorage['autonomousParkAI.renovationLessons.v1'],'incomplete test must not be accepted');
    r.flags=2;p.fire('ride.ratings.calculate',{rideId:r.id,excitement:530,intensity:640,nausea:290});
    // The second test is closed immediately too, with no visitor operations.
    p.fire('action.query',close);
    const db=p.sharedStorage['autonomousParkAI.renovationLessons.v1'];assert(db&&db.lessons.length===1);
    const l=db.lessons[0];assert.equal(l.before.track,oldTrack);assert.equal(l.before.openTrack,true);assert.equal(l.after.openTrack,true);
    equal(l.ratingDelta,[5,9,10]);assert.equal(l.boostersAdded,1);assert.equal(l.brakesAdded,0);assert.equal(l.blockBrakesAdded,0);
    assert.equal(l.measurement,'test');assert(l.verifiedFreshRatings);assert.equal(l.count,2);assert.equal(db.byType['15'].boosterExamples,1);
    assert.equal(r.status,'testing');assert(!p.actions.some(a=>a[0]==='execute'));
});
check('native track control roles and legacy global lessons migration distinguish normal brake, block brake and booster without data loss',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,global='autonomousParkAI.renovationLessons.v1';
    function legacy(type,brake){return {schema:1,source:'player',before:{rideType:17,rating:[665,818,518],track:'0:0:16:0:0',brakes:0,mode:1},after:{rideType:17,rating:[668,818,523],track:'0:0:16:0:'+type,brakes:brake,mode:34},stationChanged:false,brakesAdded:brake,verifiedFreshRatings:true,key:'legacy:'+type};}
    const saved={schema:1,lessons:[legacy(216,0),legacy(100,1),legacy(99,1)],byType:{'17':{count:3,queueCount:0,queueSum:0,stationExamples:0}}};
    p.sharedStorage[global]=clone(saved);p.plugin.main();
    const db=p.sharedStorage[global];assert.equal(db.classificationVersion,2);assert.equal(db.lessons.length,3);assert.equal(db.byType['17'].count,3);
    equal(db.lessons.map(l=>[l.brakesAdded,l.blockBrakesAdded,l.boostersAdded]),[[0,1,0],[0,0,1],[1,0,0]]);
    equal(db.lessons.map(l=>l.key),saved.lessons.map(l=>l.key));assert.equal(db.byType['17'].blockBrakeExamples,1);assert.equal(db.byType['17'].boosterExamples,1);assert.equal(db.byType['17'].brakeExamples,1);
    assert.equal(e.trackControls.role(99),'brake');assert.equal(e.trackControls.role(100),'booster');assert.equal(e.trackControls.role(216),'blockBrake');assert(!e.trackControls.stopping(100));assert(e.trackControls.stopping(216));
    e.renovationLearning.reset();e.renovationLearning.onStartup();equal(p.sharedStorage[global],db);
});
check('existing block brake in station approach prevents redundant brake or station surgery',()=>{
    const {p,e,r,rows,render}=renovationPark();rows[rows.length-2].type=216;rows[rows.length-1].type=0;render();
    const x={name:r.name,id:r.id,identity:e.incidentRecovery.identity(r),breakdown:'brakes_failure',stage:'pending'};
    assert(!e.rideImprovement.candidate(x,r));assert(!e.stationRelocation.candidate(x,r));assert(!p.actions.some(a=>a[0]==='execute'));
});


if(process.env.PARK_AI_TRAINING_JSON)check('actual existing training JSON migrates every retained lesson without deleting original geometry',()=>{
    const source=JSON.parse(fs.readFileSync(process.env.PARK_AI_TRAINING_JSON,'utf8')).autonomousParkAI.renovationLessons.v1;
    const p=sandbox(testBuild),global='autonomousParkAI.renovationLessons.v1';
    p.sharedStorage[global]=clone(source);p.plugin.main();const m=p.sharedStorage[global];assert.equal(m.classificationVersion,2);assert.equal(m.lessons.length,source.lessons.length);
    m.lessons.forEach((v,i)=>{const a=source.lessons[i];assert.equal(v.key,a.key);assert.equal(v.before.track,a.before.track);assert.equal(v.after.track,a.after.track);equal(v.ratingDelta,a.ratingDelta);});
    const dipper=m.lessons.find(l=>l.after.ride==='Big Dipper'),blaster=m.lessons.find(l=>l.after.ride==='Dynamite Blaster');
    assert(dipper&&dipper.brakesAdded===1&&dipper.stationChanged);assert(blaster&&blaster.blockBrakesAdded===1&&blaster.brakesAdded===0);
    console.log('Training input: '+m.lessons.length+' retained renovation lessons verified.');
});


check('adaptive reserves scale with operating costs, not one-off builds',()=>{
 const p=sandbox(testBuild);p.plugin.main();const e=p.env.__testEngines;
 for(let i=0;i<3;i++){p.api.state.profile=i;const base=e.reserves.cashReserve(p.api.analyse());
 p.park.getMonthlyExpenditure=k=>[0,k==='ride_construction'?-900000:0,0];assert.equal(e.reserves.cashReserve(p.api.analyse()),base);
 p.park.getMonthlyExpenditure=k=>[0,k==='wages'?-90000:0,0];assert(e.reserves.cashReserve(p.api.analyse())>base);
 p.park.getMonthlyExpenditure=()=>[0,0,0];}
});
check('every profile can research at maximum with reserves and funds available, and cut spending when poor',()=>{
 for(let i=0;i<3;i++){const p=sandbox(testBuild);p.plugin.main();p.api.state.profile=i;const e=p.env.__testEngines;p.park.cash=2000000;assert.equal(e.research.fundingChoice(p.api.analyse()),3);p.park.cash=10;assert.equal(e.research.fundingChoice(p.api.analyse()),0);}
});
check('route budget adapts to park size, demand, and failed site searches',()=>{
 const p=sandbox(testBuild,{size:128}),e=p.env.__testEngines;
 for(let i=0;i<3;i++)assert(e.config.accessProfile(i,4000,10,p.map.size).cap>e.config.accessProfile(i,10,0,p.map.size).cap);
});
check('repeated demand allows more than two ordinary flat rides; untested rides prevent speculative duplicates',()=>{
 const p=sandbox(testBuild);p.plugin.main();const e=p.env.__testEngines,k={type:21,flat:true,tracked:false,cat:'gentle'};
 for(let i=0;i<3;i++){p.api.state.profile=i;const r=[0,1,2].map(id=>({id,type:21,status:'open',stations:[{queueTime:30}],profit:100,popularity:95}));assert.equal(e.rideDemand.rideTypeTarget(k,p.api.analyse(),500000,r),4);r[0].status='testing';assert.equal(e.rideDemand.rideTypeTarget(k,p.api.analyse(),500000,r),3);}
});
check('staffing demand can exceed twenty with no fixed per-type ceiling',()=>{
 const p=sandbox(testBuild,{size:256,park:{guests:6000,cash:20000000}});p.plugin.main();const e=p.env.__testEngines;const s=p.api.analyse();s.staff.mechanic=30;s.staff.handyman=20;
 const plan=e.staffing.staffingPlan(s);assert(plan&&plan.action==='staffhire'&&plan.args.staffType===0);assert(/\/40/.test(plan.label)||Number(plan.label.match(/\/(\d+)/)[1])>20);
});
check('land purchase funding can exceed the old share after repeated scarcity while keeping ride cost reserved',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines;for(let i=0;i<3;i++){const n=e.landGeometry.landQuoteLimit(100000,50000,i,{scarce:true},12);assert.equal(n,50000);}
});
check('native staff actions are proposed only for verified AI hires, after sustained surplus, with player staff protected',()=>{
 const p=sandbox(testBuild,{park:{guests:10,cash:600000,getMonthlyExpenditure:k=>[0,k==='wages'?-1000:0,0]}});p.plugin.main();const e=p.env.__testEngines;
 p.env.scenario.objective={type:'none'};
 const mk=id=>({id,name:'Cleaner '+id,staffType:'handyman',orders:7,patrolArea:{tiles:[]},x:64,y:64});
 p.staff.push(mk(1),mk(2),mk(3),mk(4));
 e.staffing.onResult({action:'staffhire'},{error:0,peep:4});
 let snap=p.api.analyse();snap.staff.mechanic=3;snap.staff.security=3;e.staffing.staffingPlan(snap);
 p.dt.monthsElapsed+=2;snap=p.api.analyse();snap.staff.mechanic=3;snap.staff.security=3;
 const plan=e.staffing.staffingPlan(snap);assert(plan&&plan.action==='stafffire'&&plan.args.id===4);
 e.staffing.observe({action:'staffsetname',args:{id:4},result:{error:0}});
 assert.equal(e.staffing.staffingPlan(snap),null);
});


check('loan funding rounds small deficits below former €1000 step and never exceeds native loan room',()=>{
 const p=sandbox(testBuild);p.plugin.main();const e=p.env.__testEngines;
 const f={enabled:true,budget:100000,base:0,available:1000,room:10000};
 const funded=e.projectCredit.projectFunding(f,1250);
 assert(funded&&funded.finance.expected>=250&&funded.finance.expected<1000);
 assert.equal(e.projectCredit.projectFunding({...f,room:200},1250),null);
});
check('AI may assign and later release its own cleaner patrol, while keeping a roaming cleaner',()=>{
 const p=sandbox(testBuild,{size:64,park:{guests:40,cash:600000}});p.plugin.main();
 p.env.scenario.objective={type:'none'};
 const e=p.env.__testEngines, litter=p.map.getAllEntities('litter');
 const mk=id=>({id,name:'Cleaner '+id,staffType:'handyman',orders:7,patrolArea:{tiles:[]},x:64,y:64});
 p.staff.push(mk(1),mk(2));
 e.staffing.onResult({action:'staffhire'},{error:0,peep:2});
 for(let i=0;i<5;i++)litter.push({x:64+i,y:64,z:16});
 let snap=p.api.analyse();snap.staff.mechanic=2;snap.staff.security=2;
 const plan=e.staffing.staffingPlan(snap);assert(plan&&plan.action==='staffsetpatrolarea'&&plan.args.id===2&&plan.args.mode===0);
 // Mock native area readback.
 p.staff[1].patrolArea.tiles=[{x:64,y:64}];
 e.staffing.onResult(plan,{error:0});
 litter.length=0;snap=p.api.analyse();snap.staff.mechanic=2;snap.staff.security=2;
 assert.equal(e.staffing.staffingPlan(snap),null);
 p.dt.ticksElapsed+=1024;const clear=e.staffing.staffingPlan(snap);
 assert(clear&&clear.action==='staffsetpatrolarea'&&clear.args.id===2&&clear.args.mode===2);
});

check('bottom and top motors share native absolute bounds; high rides and paths no longer stop at Z512',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines;
 assert.equal(e.bottomLevel.floorAllowed(8),false);assert.equal(e.bottomLevel.floorAllowed(16),true);
 assert.equal(e.bottomLevel.floorAllowed(17),false);assert.equal(e.topLevel.ceilingAllowed(1984,48,true),true);
 assert.equal(e.topLevel.ceilingAllowed(1992,32,true),false);assert.equal(e.topLevel.ceilingAllowed(1992,48,false),false);
 assert(e.buildVolume.trackPartFree({x:10,y:10},600));assert(e.pathGeometry.pathSpace({x:10,y:10},600,false));
 assert(!e.buildVolume.trackPartFree({x:10,y:10},8));assert(!e.pathGeometry.pathSpace({x:10,y:10},2000,false));
 const underground={type:'surface',baseZ:144,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true};
 const base=p.map.getTile;p.map.getTile=(x,y)=>x===10&&y===10?{elements:[underground]}:base(x,y);
 assert(e.buildVolume.trackPartFree({x:10,y:10},16));
 const levels=e.verticalSpace.candidateLevels(underground,[underground,{type:'track',baseZ:176,clearanceZ:240}],144,16,true);
 assert(levels.includes(112));assert(levels.includes(240));assert(levels.every(z=>e.topLevel.ceilingAllowed(z,32,true)));
});
check('land and construction rights are independent and obey full, aerial and dry underground requirements',()=>{
 const p=sandbox(testBuild,{park:{landPrice:500,constructionRightsPrice:100}}),e=p.env.__testEngines;
 const both={type:'surface',baseZ:144,slope:0,waterHeight:0,ownership:12,hasOwnership:false,hasConstructionRights:false};
 assert(e.rightsPolicy.offered(both,0));assert(e.rightsPolicy.offered(both,1));
 assert.equal(e.rightsPolicy.requirement(both,144,32,false,true),0);
 assert.equal(e.rightsPolicy.requirement(both,192,32,false,true),1);
 assert.equal(e.rightsPolicy.requirement(both,80,48,false,true),1);
 assert.equal(e.rightsPolicy.requirement(both,192,32,true,true),0);
 assert.equal(e.rightsPolicy.requirement({...both,ownership:4},144,32,false,true),-1);
 assert.equal(e.rightsPolicy.requirement({...both,ownership:8},192,32,false,true),0);
 assert.equal(e.rightsPolicy.requirement({...both,ownership:1,hasConstructionRights:true},80,48,false,false),-2);
 assert.equal(e.rightsPolicy.requirement({...both,ownership:1,hasConstructionRights:true,waterHeight:160},80,48,false,false),-1);
 assert.equal(e.rightsPolicy.requirement({...both,ownership:1,hasConstructionRights:true},128,32,false,false),-1);
});
check('exact mixed corridor footprint acquires full land and bridge/tunnel rights in correct sequence without mutating map',()=>{
 const p=sandbox(testBuild,{park:{landPrice:500,constructionRightsPrice:100}}),e=p.env.__testEngines;
 const original=p.map.getTile, at=(baseZ,ownership)=>({type:'surface',baseZ,slope:0,waterHeight:0,ownership,hasOwnership:ownership===2,hasConstructionRights:ownership===1||ownership===2});
 const tiles={'10,6':at(16,4),'11,6':at(16,12),'12,6':at(80,8),'12,7':at(80,8),'13,7':at(80,8),'13,6':at(80,8)};
 p.map.getTile=(x,y)=>tiles[x+','+y]?{elements:[tiles[x+','+y]]}:original(x,y);
 e.mapSurvey.landPreview={x:9,y:6,radius:8};
 const route=[{p:{x:10,y:6},prev:{x:9,y:6},z:48,sd:null},{p:{x:11,y:6},prev:{x:10,y:6},z:64,sd:2},{p:{x:12,y:6},prev:{x:11,y:6},z:80,sd:null}];
 const site={anchor:{x:12,y:6},paths:[],en:{x:12,y:7},ex:{x:13,y:7},footprint:[{x:13,y:6}]};
 const steps=e.landGeometry.purchaseFootprint({kind:{tracked:false}},site,80,'test',route);
 assert(steps);assert.equal(steps.length,6);assert.equal(steps.filter(t=>t.setting===0).length,4);assert.equal(steps.filter(t=>t.setting===1).length,2);
 assert(steps.slice(0,4).every(t=>t.setting===0));assert(!tiles['12,6'].hasOwnership);
 assert(e.mapSurvey.surface(e.mapSurvey.elements(12,6)).hasOwnership);
 assert(!e.mapSurvey.surface(e.mapSurvey.rawElements(12,6)).hasOwnership);
 // A slope intersecting a rights-only surface must instead demand full land; not purchasable here.
 assert.equal(e.landGeometry.purchaseFootprint({kind:{tracked:false}},site,80,'bad',[{...route[0],z:16},...route.slice(1)]),null);
 // A fully underground rights corridor can also be represented.
 tiles['10,6'].baseZ=128;
 assert(e.landGeometry.purchaseFootprint({kind:{tracked:false}},site,80,'tunnel',route));
});
check('rights-only geometry permits dry underground and raised paths but not queues or ground-level building',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,old=p.map.getTile;
 const g={type:'surface',baseZ:144,slope:0,waterHeight:0,ownership:1,hasOwnership:false,hasConstructionRights:true};
 p.map.getTile=(x,y)=>x===10&&y===10?{elements:[g]}:old(x,y);
 const q={x:10,y:10};
 assert(e.pathGeometry.pathSpace(q,64,false));assert(e.pathGeometry.pathSpace(q,192,false));assert(!e.pathGeometry.pathSpace(q,64,true));
 assert(!e.pathGeometry.pathSpace(q,144,false));assert(!e.buildVolume.rideFootFree(q,192));assert(e.buildVolume.trackPartFree(q,64));
 assert(!e.buildVolume.trackPartFree(q,112));assert(!e.buildVolume.trackPartFree(q,2016));
});
check('native support rejection proposes safe raised ground and re-quotes before proceeding; protected ground unchanged',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,old=p.map.getTile;
 const g={type:'surface',baseZ:16,slope:0,waterHeight:0,parkFences:0,hasOwnership:true,hasConstructionRights:true};
 const q={x:12,y:12};p.map.getTile=(x,y)=>x===12&&y===12?{elements:[g]}:old(x,y);
 e.parkState.state.profile=2;e.parkState.state.terrainWork=true;
 const parts=[{p:q,z:192}];
 const levels=e.trackTerrain.trackLandCandidates(parts,16,-1,{},null,false,true);
 assert(levels.length);assert(levels.every(c=>c.z>g.baseZ&&c.z<=192&&c.mode==='support'));
 let done=false,failed=false,edits=0;
 e.terrainPreflight.runTerrainPreflight([{terrainParts:parts}],{schedule:f=>f(),active:()=>true,progress:()=>{},
  quote:(s,cb)=>cb(g.baseZ>=64?{error:0,cost:0}:{error:1,errorMessage:'Too high for supports'}),
  candidates:(s,tried,mode,res)=>e.trackTerrain.trackLandCandidates(parts,16,-1,tried,mode,false,e.trackTerrain.trackSupportError(res)),
  edit:(s,c,cb)=>{g.baseZ=c.z;edits++;cb(true);},fail:()=>{failed=true;},done:()=>{done=true;}});
 assert(done&&!failed&&edits>0&&g.baseZ>=64);
 g.baseZ=16;g.hasOwnership=false;
 assert.equal(e.trackTerrain.trackLandCandidates(parts,16,-1,{},null,false,true).length,0);
 g.hasOwnership=true;g.waterHeight=64;
 assert.equal(e.trackTerrain.trackLandCandidates(parts,16,-1,{},null,false,true).length,0);
});
check('native land purchase queries every parcel first, buys ground then rights, and reserves corridor without building immediately',()=>{
 const p=sandbox(testBuild,{park:{landPrice:500,constructionRightsPrice:100,cash:1000000}}),e=p.env.__testEngines;
 p.plugin.main();e.parkState.state.running=true;e.parkState.state.landExpansion=true;e.parkState.state.profile=2;
 const g=(ownership)=>({type:'surface',baseZ:16,slope:0,waterHeight:0,ownership,hasOwnership:false,hasConstructionRights:false});
 const surfaces={'11,10':g(8),'12,10':g(12)},old=p.map.getTile;
 p.map.getTile=(x,y)=>surfaces[x+','+y]?{elements:[surfaces[x+','+y]]}:old(x,y);
 const order=[];p.ctx.queryAction=(act,args,cb)=>{order.push('q'+args.setting);cb({error:0,cost:100});};
 p.ctx.executeAction=(act,args,cb)=>{order.push('e'+args.setting);const tile=surfaces[args.x1/32+','+args.y1/32];if(args.setting===0)tile.hasOwnership=true;else tile.hasConstructionRights=true;cb({error:0,cost:100});};
 e.runtimeJobs.slicedRuntime=false;
 const project={site:{anchor:{x:11,y:10}},accessPlan:{route:[{}]}};
 e.landPurchaseExecutor.runLandPurchase({steps:[{p:{x:11,y:10},setting:0},{p:{x:12,y:10},setting:1}],buildCost:1000,budget:100000,landLimit:10000,project,label:'mixed test'});
 equal(order,['q0','q1','q0','e0','q1','e1']);assert.equal(e.parkState.state.expansionProject,project);
 assert(surfaces['11,10'].hasOwnership&&surfaces['12,10'].hasConstructionRights);
});

check('real corridor planner finds a jointly purchasable ride across a construction-rights strip',()=>{
 const p=sandbox(testBuild,{size:25,park:{landPrice:500,constructionRightsPrice:100,cash:1000000}}),e=p.env.__testEngines;
 e.parkState.state.profile=2;e.parkState.state.noSiteRounds=8;e.parkState.state.spaceMisses=5;
 const path=(edges)=>({type:'footpath',baseZ:80,clearanceZ:112,edges,isGhost:false,isQueue:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});
 p.map.getTile=(x,y)=>{
  const owned=x<=6, sale=x>=10, rights=x>=7&&x<=9, z=rights?16:80;
  const g={type:'surface',baseZ:z,clearanceZ:z,slope:0,waterHeight:0,parkFences:0,ownership:owned?2:sale?8:4,hasOwnership:owned,hasConstructionRights:owned};
  // Saturated owned area: no adjacent surface footprint, but a normal root leads east.
  if(owned&&y===10&&x>=3)return {elements:[g,path(x===6?1:x===3?4:5)]};
  return {elements:owned?[g,{type:'large_scenery',baseZ:16,clearanceZ:240,isGhost:false}]:[g]};
 };
 e.mapSurvey.landPreview={x:6,y:10,radius:18};
 const item={kind:p.api.catalogKind(21),object:0,design:null,score:100,priority:5};
 const root={x:6,y:10,z:80},profile=e.config.accessProfile(2,100,5,p.map.size);
 const plan=e.expansionPlanner.legacyExpansionPlan([item],[root],profile,200000,true);
 assert(plan&&plan.project&&plan.route.length>=3, JSON.stringify(e.parkState.state.trace.slice(0,5)));
 const lots=e.landGeometry.purchaseFootprint(item,plan.project.site,plan.project.z,'actual-route',plan.route);
 assert(lots&&lots.some(t=>t.setting===0)&&lots.some(t=>t.setting===1));
 assert.equal(e.mapSurvey.rawElements(7,10)[0].hasConstructionRights,false);
 assert.equal(p.actions.length,0);
});
check('real corridor planner finds a jointly purchasable ride through a dry underground construction-rights strip',()=>{
 const p=sandbox(testBuild,{size:25,park:{landPrice:500,constructionRightsPrice:100,cash:1000000}}),e=p.env.__testEngines;
 e.parkState.state.profile=2;e.parkState.state.noSiteRounds=8;e.parkState.state.spaceMisses=5;
 const path=(edges)=>({type:'footpath',baseZ:80,clearanceZ:112,edges,isGhost:false,isQueue:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});
 p.map.getTile=(x,y)=>{
  const owned=x<=6, sale=x>=10, rights=x>=7&&x<=9, z=rights?144:80;
  const g={type:'surface',baseZ:z,clearanceZ:z,slope:0,waterHeight:0,parkFences:0,ownership:owned?2:sale?8:4,hasOwnership:owned,hasConstructionRights:owned};
  // Saturated owned area: no adjacent surface footprint, but a normal root leads east.
  if(owned&&y===10&&x>=3)return {elements:[g,path(x===6?1:x===3?4:5)]};
  return {elements:owned?[g,{type:'large_scenery',baseZ:16,clearanceZ:240,isGhost:false}]:[g]};
 };
 e.mapSurvey.landPreview={x:6,y:10,radius:18};
 const item={kind:p.api.catalogKind(21),object:0,design:null,score:100,priority:5};
 const root={x:6,y:10,z:80},profile=e.config.accessProfile(2,100,5,p.map.size);
 const plan=e.expansionPlanner.legacyExpansionPlan([item],[root],profile,200000,true);
 assert(plan&&plan.project&&plan.route.length>=3, JSON.stringify(e.parkState.state.trace.slice(0,5)));
 const lots=e.landGeometry.purchaseFootprint(item,plan.project.site,plan.project.z,'actual-route',plan.route);
 assert(lots&&lots.some(t=>t.setting===0)&&lots.some(t=>t.setting===1));
 assert.equal(e.mapSurvey.rawElements(7,10)[0].hasConstructionRights,false);
 assert.equal(p.actions.length,0);
});


function districtFixture(stripZ=16, sale='mixed'){
 const p=sandbox(testBuild,{size:31,park:{landPrice:500,constructionRightsPrice:100,cash:1000000}}),e=p.env.__testEngines,st=e.parkState.state;
 st.profile=2;st.noSiteRounds=8;st.spaceMisses=5;st.running=true;st.landExpansion=true;st.building=true;st.autonomous=true;
 const tiles=new Map(),path=(z,edges)=>({type:'footpath',baseZ:z,clearanceZ:z+32,edges,isGhost:false,isQueue:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});
 for(let x=1;x<30;x++)for(let y=1;y<30;y++){
  const owned=x<=6||(sale==='rights'&&x>=10),land=x>=10&&!owned,rights=x>=7&&x<=9, z=rights?stripZ:80;
  const g={type:'surface',baseZ:z,clearanceZ:z,slope:0,waterHeight:0,parkFences:0,ownership:owned?2:land?8:4,hasOwnership:owned,hasConstructionRights:owned};
  const es=[g];
  if(x<=6){if(y===10&&x>=3)es.push(path(80,x===6?1:x===3?4:5));else es.push({type:'large_scenery',baseZ:16,clearanceZ:240,isGhost:false});}
  // A real independent path crossing the bridge below it.
  if(rights&&stripZ===16&&x===8)es.push(path(16,(1<<1)|(1<<3)));
  tiles.set(x+','+y,es);
 }
 p.map.getTile=(x,y)=>({elements:tiles.get(x+','+y)||[]});
 const root={x:6,y:10,z:80},item={kind:p.api.catalogKind(0),object:0,design:null,score:100,priority:5},profile=e.config.accessProfile(2,100,5,p.map.size),snapshot={openRides:1,guests:100,month:2,noMoney:false};
 return {p,e,st,tiles,root,item,profile,snapshot};
}
check('space-first purchase planning finds a complete bridge district with NO ready coaster geometry',()=>{
 const f=districtFixture(),{p,e,root,item,profile,snapshot}=f;
 const plan=e.landPurchasePlanner.landPurchasePlan([item],[root],profile,200000,snapshot,false);
 assert(plan&&plan.strategicAccess,JSON.stringify(f.st.trace.slice(0,8)));
 assert(plan.steps.some(t=>t.setting===0)&&plan.steps.some(t=>t.setting===1));
 assert.equal(plan.project,undefined);assert(plan.strategicAccess.areaRoom>=12);
 assert(plan.steps.every(t=>!f.tiles.get(t.p.x+','+t.p.y)[0].hasOwnership));
 assert.equal(p.actions.length,0);assert.equal(e.mapSurvey.landPreview,null);
 assert(e.districtAcquisition.validate(plan,true));
});
check('space-first purchase planner finds a dry tunnel district and supports rights-only expansion',()=>{
 for(const [z,sale] of [[144,'mixed'],[16,'rights']]){
  const f=districtFixture(z,sale),{p,e,root,item,profile,snapshot}=f;
  const plan=e.landPurchasePlanner.landPurchasePlan([item],[root],profile,200000,snapshot,false);
  assert(plan&&plan.strategicAccess,JSON.stringify(f.st.trace.slice(0,8)));
  assert(plan.steps.some(t=>t.setting===1));
  assert.equal(plan.steps.some(t=>t.setting===0),sale==='mixed');
  assert(e.districtAcquisition.validate(plan,true));assert.equal(p.actions.length,0);
 }
});
check('time-sliced actual land planner resumes exact checkpoint after the old deadline and later round',()=>{
 const f=districtFixture(),{p,e,st,root,item,profile,snapshot}=f;
 const checkpoint=e.landSearchState.checkpoint([item],[root],profile,false);
 let result=e.landSearchState.advance(checkpoint,200000,snapshot);
 assert(!result.done);assert(e.landSearchState.inProgress());const work=checkpoint.work;
 // Rotate anchors and ready types, like the real catalog; retain stable input and memo.
 p.dt.ticksElapsed+=361;st.cycles+=1;
 const continued=e.landSearchState.checkpoint([],[{x:3,y:10,z:80}],profile,false);
 assert.equal(continued,checkpoint);assert.equal(continued.work,work);assert.equal(continued.roots[0].x,6);
 let loops=0;
 while(!result.done&&loops++<4000){result=e.landSearchState.advance(continued,200000,snapshot);}
 assert(result.done&&result.value&&result.value.strategicAccess,JSON.stringify(st.trace.slice(0,4)));
 assert(!e.landSearchState.inProgress());assert(loops>0);assert.equal(p.actions.length,0);
});
check('land search checkpoints clear on real map-changing action, profile changes, or a new park; dry preview does not replace them',()=>{
 const f=districtFixture(),{e,st,root,item,profile}=f;
 let a=e.landSearchState.checkpoint([item],[root],profile);
 st.dry=true;let d=e.landSearchState.checkpoint([],[],profile);assert.notEqual(d,a);
 st.dry=false;assert.equal(e.landSearchState.checkpoint([],[],profile),a);
 e.corridorState.resetCorridor();assert(!e.landSearchState.inProgress());
 a=e.landSearchState.checkpoint([item],[root],profile);st.profile=1;assert.notEqual(e.landSearchState.checkpoint([item],[root],profile),a);
 a=e.landSearchState.checkpoint([item],[root],profile);st.generation++;assert.notEqual(e.landSearchState.checkpoint([item],[root],profile),a);
});
check('legacy standalone district geometry can be inspected but neither land nor public roads execute without a reserved ride',()=>{
 const f=districtFixture(),{p,e,st,tiles,root,item,profile,snapshot}=f;
 p.plugin.main();st.running=true;st.landExpansion=true;st.profile=2;st.noSiteRounds=8;st.spaceMisses=5;
 const plan=e.landPurchasePlanner.landPurchasePlan([item],[root],profile,200000,snapshot,false);
 assert(plan&&plan.strategicAccess&&!plan.project);
 const old=tiles.get(plan.strategicAccess.route[0].p.x+','+plan.strategicAccess.route[0].p.y);
 old.push({type:'large_scenery',baseZ:0,clearanceZ:200,isGhost:false});
 assert(!e.districtAcquisition.validate(plan,true));old.pop();assert(e.districtAcquisition.validate(plan,true));
 const before=p.actions.length;e.runtimeJobs.slicedRuntime=false;
 e.landPurchaseExecutor.runLandPurchase(plan);
 assert.equal(p.actions.length,before);assert(!e.districtAcquisition.hasPending());
 e.expansionExecutor.runExpansion(plan.strategicAccess);
 assert.equal(p.actions.length,before);assert.equal(Object.keys(st.areaPlan).length,0);
});

function liveDistrictFixture(){
 const f=districtFixture(),{p,e,st,root}=f;
 p.park.bankLoan=0;p.park.research.stage='finished_all';
 p.park.research.inventedItems=[{type:'ride',rideType:0,category:'rollercoaster',object:0},{type:'ride',rideType:21,category:'gentle',object:0}];
 p.plugin.main();st.running=true;st.landExpansion=true;st.profile=2;st.noSiteRounds=8;st.spaceMisses=5;st.guestAwareness=false;
 st.anchorCache[root.x+','+root.y+':'+root.z]=root;
 for(let y=1;y<p.map.size.y-1;y++)for(let x=1;x<p.map.size.x-1;x++)e.spaceAtlas.atlasObserve({x,y},p.map.getTile(x,y).elements);
 const snapshot=e.parkAnalysis.analyse();snapshot.openRides=1;snapshot.rides=1;st.snapshot=snapshot;
 e.runtimeJobs.slicedRuntime=true;
 return Object.assign(f,{snapshot});
}
function finishBackground(f){
 const {p,e}=f;
 for(let i=0;i<8000&&e.landSearchState.backgroundPending();i++){p.dt.ticksElapsed++;e.backgroundScheduler.pumpBackground();}
 assert(e.landSearchState.hasReady(),e.landSearchState.status());
}
check('actual land background scheduling leaves the foreground continuation, trace, busy flag and virtual map isolated',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,item,profile,snapshot}=f;
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));
 let foreground=0;
 st.trace=['foreground trace'];st.buildNote='Foreground ride search';
 e.workScheduler.schedulePlanning(()=>{foreground++;});
 const continuation=e.workScheduler.planningContinuation;
 const trace=st.trace;
 assert(e.backgroundScheduler.backgroundPending());
 for(let i=0;i<20;i++){p.dt.ticksElapsed++;e.backgroundScheduler.pumpBackground();}
 assert.equal(e.workScheduler.planningContinuation,continuation);
 assert.equal(st.trace,trace);equal(st.trace,['foreground trace']);assert.equal(st.buildNote,'Foreground ride search');
 assert.equal(st.busy,true);assert.equal(e.mapSurvey.landPreview,null);assert.equal(p.actions.length,0);
 assert(e.landSearchState.status().includes('slices')||e.landSearchState.hasReady());
 // Actual central tick may interleave BG, but must resume this foreground job.
 for(let i=0;i<12&&!foreground;i++){p.dt.ticksElapsed++;e.centralEngine.tick();}
 assert.equal(foreground,1);
});
check('long background search cannot block a feasible regular ride in owned space',()=>{
 const f=liveDistrictFixture(),{p,e,st,tiles,root,item,profile,snapshot}=f;
 // Make an ordinary owned buildable plot beside the existing path.
 for(let x=1;x<=6;x++)for(let y=1;y<30;y++){const es=tiles.get(x+','+y);if(es[1]&&es[1].type==='large_scenery')es.pop();}
 // Only a compact proven flat ride, no expensive layout generation.
 p.park.research.inventedItems=[{type:'ride',rideType:21,category:'gentle',object:0}];
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));
 let done=false,plan=null;
 const r=e.constructionPlanner.constructionPlan(snapshot,v=>{done=true;plan=v;});
 assert.equal(r,e.workScheduler.PLAN_PENDING);
 for(let i=0;i<3000&&!done&&e.workScheduler.planningContinuation;i++){
  const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;
  p.dt.ticksElapsed++;q.fn();
  if(i%4===0&&e.landSearchState.backgroundPending())e.backgroundScheduler.pumpBackground();
 }
 assert(done&&plan&&plan.construction,st.buildNote+' | '+st.trace.join(' / '));
 assert.equal(p.actions.length,0);
});
check('older standalone background acquisition is discarded instead of purchasing or building meaningless roads',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,item,profile,snapshot}=f;
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));finishBackground(f);
 assert(e.landSearchState.readyPlan(snapshot,100)===null);assert(e.landSearchState.hasReady());
 const ready=e.landSearchState.readyPlan(snapshot,200000);assert(ready&&ready.strategicAccess&&!ready.project);
 let done=false,plan=null;st.finance=false;st.marketing=false;
 const r=e.decision.decide(snapshot,false,v=>{done=true;plan=v;});
 if(r!==e.workScheduler.PLAN_PENDING){done=true;plan=r;}
 for(let n=0;n<3000&&!done&&e.workScheduler.planningContinuation;n++){
  const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed++;q.fn();
 }
 assert(done);assert(!plan||!plan.strategicAccess);assert(!e.landSearchState.hasReady());
 assert.equal(p.actions.length,0);assert(st.trace.some(t=>t.includes('Unassigned land proposal discarded')));
});
check('ready background plan is invalidated before spending on changed land, and lifecycle resets active jobs',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,item,profile,snapshot,tiles}=f;
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));finishBackground(f);
 const plan=e.landSearchState.readyPlan(snapshot,200000);
 const t=plan.strategicAccess.route[0];tiles.get(t.p.x+','+t.p.y).push({type:'large_scenery',baseZ:0,clearanceZ:240,isGhost:false});
 assert.equal(e.landSearchState.readyPlan(snapshot,200000),null);assert(!e.landSearchState.hasReady());assert.equal(p.actions.length,0);
 e.landSearchState.resetSearch();assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));
 st.dry=true;assert(!e.landSearchState.backgroundPending());st.dry=false;
 e.lifecycle.stop('test');assert(!e.landSearchState.backgroundPending());assert(!e.landSearchState.inProgress());
});

check('background work cannot run during native build continuation or paused/dry park; search resumes same checkpoint',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,item,profile,snapshot}=f;
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));
 const job=e.landSearchState.checkpoint([item],[root],profile,false);
 e.landSearchState.pump();assert.equal(job.slices,1);
 e.workScheduler.buildContinuation=()=>{};e.landSearchState.pump();assert.equal(job.slices,1);e.workScheduler.buildContinuation=null;
 p.ctx.paused=true;e.landSearchState.pump();assert.equal(job.slices,1);p.ctx.paused=false;
 st.dry=true;e.landSearchState.pump();assert.equal(job.slices,1);st.dry=false;
 e.landSearchState.pump();assert.equal(job.slices,2);assert.equal(e.landSearchState.checkpoint([],[root],profile,false),job);
});

check('even a completed land proposal yields to a newly available feasible ride on owned land',()=>{
 const f=liveDistrictFixture(),{p,e,st,tiles,root,item,profile,snapshot}=f;
 assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));finishBackground(f);
 for(let x=1;x<=6;x++)for(let y=1;y<30;y++){const es=tiles.get(x+','+y);if(es[1]&&es[1].type==='large_scenery')es.pop();}
 p.park.research.inventedItems=[{type:'ride',rideType:21,category:'gentle',object:0}];
 let done=false,plan=null;
 const r=e.constructionPlanner.constructionPlan(snapshot,v=>{done=true;plan=v;});
 if(r!==e.workScheduler.PLAN_PENDING){done=true;plan=r;}
 for(let n=0;n<3000&&!done&&e.workScheduler.planningContinuation;n++){
  const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed++;q.fn();
 }
 assert(done&&plan&&plan.construction,st.buildNote+' | '+st.trace.join(' / '));
 assert(e.landSearchState.hasReady());assert.equal(p.actions.length,0);
});

check('live telemetry takes a complete native trip while AI stopped and learns validated player/existing geometry',()=>{
    const p=sandbox(testBuild,{size:40});addDescriptors(p);
    const types=[1,4,5,6,7,8,7,5],r={id:8,type:15,mode:1,classification:'ride',status:'open',flags:2,buildDate:1,excitement:820,intensity:650,nausea:350,vehicles:[0],stations:[{start:{x:128,y:128,z:16},length:1}]};
    const track=types.map((type,i)=>({type,position:{x:(4+i)*32,y:128,z:16,direction:0}}));
    track.forEach(t=>p.setTile(t.position.x/32,4,[{type:'track',baseZ:16,clearanceZ:48,ride:8,trackType:t.type,direction:0,isGhost:false,hasChainLift:t.type===4}]));
    p.map.rides.push(r);
    p.map.getTrackIterator=()=>{let i=0;return {get position(){return track[i].position;},get segment(){return {type:track[i].type};},next(){i=(i+1)%track.length;return true;}};};
    const car={id:0,ride:8,status:'waiting_to_depart',x:128,y:128,z:16,velocity:0,acceleration:0,gForces:{verticalG:100,lateralG:0},trackLocation:{...track[0].position,trackType:1}};
    p.map.getEntity=id=>id===0?car:null;p.plugin.main();const e=p.env.__testEngines;
    e.liveRideObserver.pump();
    for(let i=1;i<track.length;i++)for(let j=0;j<5;j++){
        Object.assign(car,{status:'travelling',x:track[i].position.x,velocity:1000000,trackLocation:{...track[i].position,trackType:track[i].type},gForces:{verticalG:i===3?-100:550,lateralG:220}});
        p.dt.ticksElapsed++;e.liveRideObserver.pump();
    }
    car.status='waiting_to_depart';p.dt.ticksElapsed++;e.liveRideObserver.pump();
    assert(e.liveRideObserver.hasPending(8));assert(!e.globalMemory.snapshot().telemetry);
    e.trackObserver.pump();
    const d=e.globalMemory.snapshot(), rows=Object.values(d.telemetry.records);
    assert.equal(rows.length,1);const t=rows[0];assert(t.complete);assert.equal(t.source,'existing');
    assert(t.maxSpeed>50&&t.avgSpeed>50&&t.positive>4.5&&t.lateral>1.8);
    assert(t.airTicks>0&&t.liftTicks>0&&t.distinct===7);assert(t.pairs['5,6']);
    assert.equal(p.actions.length,0);assert.equal(Object.keys(p.api.state.ownedRides).length,0);
    assert.equal(p.api.state.running,false);assert.equal(e.liveRideObserver.hasPending(8),false);
    const exact=layout(types);exact.steps[1].lift=true;assert(e.globalMemory.telemetryScore(15,exact)<0);
    const q=sandbox(testBuild);Object.assign(q.sharedStorage,clone(p.sharedStorage));q.plugin.main();
    equal(q.env.__testEngines.globalMemory.snapshot(),d);
});
function telemetryFixture(){
    const p=sandbox(testBuild,{size:40});addDescriptors(p);
    const r={id:8,type:15,mode:1,classification:'ride',status:'testing',flags:2,buildDate:1,excitement:820,intensity:650,nausea:350,vehicles:[0],stations:[{start:{x:128,y:128,z:16},length:1}]};
    const car={id:0,ride:8,status:'waiting_to_depart',x:128,y:128,z:16,velocity:0,acceleration:0,gForces:{verticalG:100,lateralG:0},trackLocation:{x:128,y:128,z:16,trackType:1}};
    p.map.rides.push(r);p.map.getEntity=id=>id===0?car:null;p.plugin.main();const e=p.env.__testEngines;
    function advance(n){for(let i=0;i<n;i++){p.dt.ticksElapsed++;e.liveRideObserver.pump();}}
    function travel(){for(let i=0;i<6;i++){Object.assign(car,{status:'travelling',x:(5+i)*32,velocity:900000,trackLocation:{x:(5+i)*32,y:128,z:16,trackType:4+i},gForces:{verticalG:100,lateralG:0}});advance(5);}}
    function end(){car.status='waiting_to_depart';advance(1);}
    e.liveRideObserver.pump();return {p,e,r,car,advance,travel,end};
}
check('live telemetry discards incomplete, edited, paused-gap, crash, multistation and dry samples',()=>{
    let f=telemetryFixture();f.travel();f.p.fire('action.execute',{action:'trackplace',args:{ride:8},result:{error:0}});f.end();assert(!f.e.liveRideObserver.hasPending(8));
    f=telemetryFixture();f.travel();f.p.ctx.paused=true;f.advance(4);f.p.ctx.paused=false;f.end();assert(!f.e.liveRideObserver.hasPending(8));
    f=telemetryFixture();f.travel();f.car.isCrashed=true;f.end();assert(!f.e.liveRideObserver.hasPending(8));
    f=telemetryFixture();f.travel();f.r.stations.push({start:{x:160,y:128,z:16}});f.end();assert(!f.e.liveRideObserver.hasPending(8));
    f=telemetryFixture();f.travel();f.p.api.state.dry=true;f.end();assert(!f.e.liveRideObserver.hasPending(8));assert(!f.e.globalMemory.snapshot().telemetry);
    f=telemetryFixture();f.travel();f.p.fire('map.change');f.end();assert(!f.e.liveRideObserver.hasPending(8));
});
check('confirmed design speed failure stores partial measurements only; no unsupported generalized rejection',()=>{
    const f=telemetryFixture(),d=layout([1,4,5,6,7,8,9,10]);
    f.travel();assert(!f.e.liveRideObserver.failure({design:d},f.r,{physics:false}));
    assert(f.e.liveRideObserver.failure({design:d},f.r,{physics:true}));
    const row=Object.values(f.e.globalMemory.snapshot().telemetry.records)[0];
    assert.equal(row.complete,false);assert.equal(row.ratings,null);assert.equal(f.e.globalMemory.telemetryScore(15,d),0);
    assert.equal(f.p.actions.length,0);
});
function measuredRow({source='player',high=8,mode=1}={}){
    return {complete:true,ticks:80,moving:70,maxSpeed:95,avgSpeed:70,metres:250,gTicks:80,positive:5.5,negative:-1,lateral:2.5,airTicks:5,reverseTicks:0,blockTicks:0,liftTicks:10,sections:[['lift',10],['travel',70]],distinct:8,pairs:{'4,5':{n:10,high,air:1,speed:75}},mode,source,ratings:[800,650,350]};
}
check('live telemetry adds bounded ranking advice for unseen layouts only after two distinct observations',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines;
    const a=layout([1,4,5,6,7,8,7,5]),b=layout([1,4,5,9,8,7,6,5]),c=layout([1,4,5,16,16,7,6,5]);
    assert(e.globalMemory.recordTelemetry(15,a,measuredRow()));
    assert(!e.globalMemory.recordTelemetry(15,a,measuredRow()));
    assert.equal(e.globalMemory.telemetryScore(15,c),0);
    assert(e.globalMemory.recordTelemetry(15,b,measuredRow({source:'existing'})));
    assert(e.globalMemory.telemetryScore(15,c)<0);assert(e.globalMemory.telemetryScore(15,c)>=-35);
    assert(!e.globalMemory.assess(15,c).reject);
    p.api.state.globalLearning=false;assert.equal(e.globalMemory.telemetryScore(15,c),0);
});
check('telemetry samples survive existing learning backup and idempotent transfer without changing native rating count',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines,d=layout([1,4,5,6,7,8,7,5]);
    e.globalMemory.record(15,d,[820,650,350],{source:'player'});assert(e.globalMemory.recordTelemetry(15,d,measuredRow()));
    assert(e.learningBackup.portableExport().includes('live runs'));
    const snapshot=e.globalMemory.snapshot(),q=sandbox(testBuild);q.plugin.main();q.parkStorage[portableKey]=clone(p.parkStorage[portableKey]);
    const f=q.env.__testEngines;f.learningBackup.portableImport();equal(f.globalMemory.snapshot(),e.memoryTransfer.normalize(snapshot));
    assert(f.learningBackup.portableImport().includes('Already imported'));
    const bad=clone(snapshot);Object.values(bad.telemetry.records)[0].gTicks=9999;
    assert.throws(()=>e.memoryTransfer.normalize(bad),/Invalid live telemetry/);
    assert.equal(e.globalMemory.snapshot().observations,1);
});
check('sampling skips more than three active trains and never issues native actions',()=>{
    const f=telemetryFixture();
    for(let id=10;id<30;id++)f.p.map.rides.push({...f.r,id,vehicles:[id]});
    f.p.map.getEntity=id=>({...f.car,id,ride:id===0?8:id});
    f.advance(16);assert(f.e.liveRideObserver.summary().includes('3 trains'));assert.equal(f.p.actions.length,0);
});

if(process.env.PARK_AI_TRAINING_JSON)check('actual existing global rating evidence survives upgrade and telemetry backup',()=>{
    const original=JSON.parse(fs.readFileSync(process.env.PARK_AI_TRAINING_JSON,'utf8')).autonomousParkAI.globalLearning.v1;
    const p=sandbox(testBuild);p.sharedStorage[key]=clone(original);p.plugin.main();const e=p.env.__testEngines;
    const before=e.globalMemory.snapshot();equal(e.memoryTransfer.normalize(original),before);
    const d=layout([1,4,5,6,7,8,7,5]);assert(e.globalMemory.recordTelemetry(15,d,measuredRow()));
    const after=e.globalMemory.snapshot();equal(after.layouts,before.layouts);equal(after.motifs,before.motifs);assert.equal(after.observations,before.observations);
    assert(e.learningBackup.localBackup().includes('live runs'));
    console.log('Existing global evidence preserved: '+Object.keys(after.layouts).length+' layouts / '+after.observations+' rating results.');
});

check('all nine new module switches alter persisted settings, with track source and scenery restored',()=>{
    const p=sandbox(testBuild);p.plugin.main();p.api.openModules();p.api.openResearch();
    const st=p.api.state,w=p.windows[0],rd=p.windows[1];
    for(const k of newFeatures){const box=w.findWidget('m_'+k);assert(box,k);assert(st[k]);box.onChange(false);assert(!st[k],k);}
    rd.findWidget('trackSource').onChange(2);rd.findWidget('sceneryMode').onChange(1);w.findWidget('m_legacyTracks').onChange(false);
    const q=sandbox(testBuild);Object.assign(q.sharedStorage,clone(p.sharedStorage));q.plugin.main();
    for(const k of newFeatures.concat('legacyTracks'))assert.equal(q.api.state[k],false,k);
    assert.equal(q.api.state.trackSource,2);assert.equal(q.api.state.sceneryMode,1);
});
check('live collection and use switches are separated, and disabling player observation still permits owned AI telemetry',()=>{
    const p=sandbox(testBuild);addDescriptors(p);p.plugin.main();const e=p.env.__testEngines,d=layout([1,4,5,6,7,8,7,5]);
    p.api.setModule('liveTelemetry',false);assert(!e.globalMemory.recordTelemetry(15,d,measuredRow()));
    p.api.setModule('liveTelemetry',true);p.api.setModule('observeTracks',false);
    assert(!e.globalMemory.recordTelemetry(15,d,measuredRow()));
    assert(e.globalMemory.recordTelemetry(15,d,measuredRow({source:'ai'})));
    const snapshot=e.globalMemory.snapshot();assert(e.globalMemory.telemetryScore(15,d)<0);
    p.api.setModule('useTelemetry',false);assert.equal(e.globalMemory.telemetryScore(15,d),0);equal(e.globalMemory.snapshot(),snapshot);
    p.api.setModule('useTelemetry',true);assert(e.globalMemory.telemetryScore(15,d)<0);
    const f=telemetryFixture();f.p.api.setModule('observeTracks',false);f.travel();f.end();assert(!f.e.liveRideObserver.hasPending(8));
    f.p.api.state.ownedRides[8]={id:8,type:15,built:1};f.e.liveRideObserver.reset();f.advance(1);f.travel();f.end();assert(f.e.liveRideObserver.hasPending(8));
});
check('accepted live measurements are named locally and shown in all learning dashboard routes without writing global knowledge',()=>{
    const f=telemetryFixture(),{p,e,r}=f,d=layout([1,4,5,6,7,8,9,10]);r.name='Playground test';
    f.travel();assert(e.liveRideObserver.failure({design:d},r,{physics:true}));assert.equal(e.telemetryJournal.read()[0].ride,'Playground test');
    assert(!JSON.stringify(e.globalMemory.snapshot()).includes('Playground test'));
    e.globalMemory.record(15,d,[820,650,350],{source:'player'});
    const shared=clone(p.sharedStorage),local=clone(p.parkStorage),actions=p.actions.length;
    p.menu['Autonomous Park AI']();p.api.openResearch();p.api.openMonitor();p.api.openModules();
    for(const [w,n] of [[p.windows[0],'knowledge'],[p.windows[1],'rdKnowledge'],[p.windows[2],'monKnowledge'],[p.windows[3],'knowledgeDetails']])assert(w.findWidget(n),n);
    p.windows[0].findWidget('knowledge').onClick();const w=p.windows[4],text=()=>w.findWidget('knowledgeList').items.flat().join(' ');
    assert(text().includes('Retained live samples: 1'));const sel=w.findWidget('knowledgeView');
    sel.onChange(1);assert(text().includes('CONFIRMED incomplete speed failure'));assert(text().includes('Peak speed'));
    assert(!text().includes('Playground test'));sel.onChange(2);assert(text().includes('Playground test'));
    sel.onChange(3);assert(text().includes('8.20 / 6.50 / 3.50'));sel.onChange(4);sel.onChange(5);sel.onChange(6);
    w.findWidget('knowledgeReload').onClick();equal(p.sharedStorage,shared);equal(p.parkStorage,local);assert.equal(p.actions.length,actions);
    p.fire('map.change');e.knowledgeWindow.open();assert.equal(p.windows.length,6);
});
check('compact growth favors nearby anchors but preserves exploratory slots and relaxes after unsuccessful rounds',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,a=[{x:60,y:60},{x:40,y:40},{x:4,y:5},{x:7,y:6}],centre=[{x:5,y:5}];
    const b=e.sitePreference.prioritize(a,centre,3,0);
    assert.equal(b[0],a[2]);assert.equal(b[1],a[0]);equal(e.sitePreference.prioritize(a,centre,3,3),a);
    assert(e.sitePreference.score(4,0)>e.sitePreference.score(28,0));
    assert(Math.abs(e.sitePreference.score(28,3))<Math.abs(e.sitePreference.score(28,0)));
});
check('independent ride-care and queue switches disable intended planning without bypassing incident observation',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;p.plugin.main();const st=p.api.state;st.running=true;
    st.queueSizing=false;assert.equal(e.adaptiveQueue.initialTarget({tracked:true,cat:'rollercoaster'},9000,null),3);
    st.adaptiveQueues=false;assert.equal(e.adaptiveQueue.plan(),null);
    st.preventiveMaintenance=false;assert.equal(e.preventiveMaintenance.plan(),null);assert.equal(e.preventiveMaintenance.mechanicTarget({},2),2);
    st.incidentRecoveryEnabled=false;assert.equal(e.incidentRecovery.plan(),null);
    st.autoRepair=false;assert.equal(e.brakeRepair.brakeRepairCandidate({},{}),null);
    st.renovationLearning=false;assert.equal(e.renovationLearning.queueBias(15),0);assert.equal(e.renovationLearning.stationEvidence(15),0);
});
check('six new independent module switches persist and are present in native UI',()=>{
    const p=sandbox(testBuild);p.plugin.main();p.api.openModules();const w=p.windows[0],st=p.api.state;
    for(const k of intelligenceFeatures){const box=w.findWidget('m_'+k);assert(box,k);assert(st[k]);box.onChange(false);assert(!st[k],k);}
    const q=sandbox(testBuild);Object.assign(q.sharedStorage,clone(p.sharedStorage));q.plugin.main();
    for(const k of intelligenceFeatures)assert.equal(q.api.state[k],false,k);
    assert(q.api.state.globalLearning);assert(q.api.state.guestAwareness);assert(q.api.state.ridePrices);
});
check('rating requirement table distinguishes measured, unavailable, and provisional data',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,r={type:0,flags:2,status:'open',excitement:800,intensity:600,nausea:300,highestDropHeight:12,numDrops:2,maxSpeed:30,maxNegativeVerticalGs:-.5};
    let rows=e.rideRequirements.assess(0,null,r);assert.equal(rows.length,4);assert(rows.every(x=>x.met));assert(rows.every(x=>x.state==='measured'));
    r.flags=0;rows=e.rideRequirements.assess(0,{steps:[],openTrack:true},r);assert(rows.every(x=>x.met===null));
    assert(e.rideRequirements.report()[0].includes('61 ride types'));
    p.api.state.rideStatRequirements=false;assert.equal(e.rideRequirements.score({type:0},layout([1,0,0])),0);assert.equal(e.rideRequirements.assess(0,null,r).length,0);
});
check('proximity counts actual nearby elements, excluding ghosts and own track',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,piece={x:5,y:5,z:16};
    p.setTile(5,5,[{type:'track',baseZ:16,ride:4},{type:'small_scenery',baseZ:16,isGhost:true}]);
    p.setTile(4,5,[{type:'track',baseZ:16,ride:8},{type:'wall',baseZ:16}]);
    const q=e.proximityAnalysis.measure([piece],4);assert.equal(q.track,1);assert.equal(q.scenery,1);assert.equal(q.samples,1);
    p.setTile(4,5,[]);const m=e.proximityAnalysis.measure([piece],4);assert.equal(m.track,0);assert.equal(m.scenery,0);
    p.setTile(5,5,[{type:'wall',baseZ:16}]);assert(e.proximityAnalysis.score({type:0},{origin:{x:5,y:5},dir:0,design:{steps:[{x:0,y:0,z:0}]}},16)>0);
    p.api.state.proximityAnalysis=false;assert.equal(e.proximityAnalysis.measure([piece],4),null);
});
check('guest heatmap samples spatial hunger, thirst, toilets, litter and fresh lost thoughts',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,g=p.map.getAllEntities('guest'),l=p.map.getAllEntities('litter');
    g.push({x:128,y:128,hunger:12,thirst:250,toilet:200,thoughts:[{type:'lost',freshness:1}]},{x:144,y:128,hunger:220,thirst:15,toilet:0,thoughts:[{type:'lost',freshness:5}]});l.push({x:128,y:128});
    const h=e.parkHeatmap.survey(),z=h.zones['0,0'];assert.equal(h.sample,2);assert.equal(z.food,1);assert.equal(z.drink,1);assert.equal(z.toilet,1);assert.equal(z.lost,1);assert.equal(z.litter,1);
    assert(e.parkHeatmap.siteBias(h,28,{origin:{x:4,y:4}})>0);assert.equal(e.parkHeatmap.siteBias(h,28,{origin:{x:60,y:60}}),0);
    p.api.state.parkHeatmap=false;assert.equal(e.parkHeatmap.survey(),null);assert.equal(e.parkHeatmap.siteBias(h,28,{origin:{x:4,y:4}}),0);
});
check('guest statistics retain distributions and soft demand bias with unknown fields',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,g=p.map.getAllEntities('guest');
    for(let i=0;i<20;i++)g.push({maxIntensity:2,hunger:15,toilet:200,happiness:220});
    const v=e.guestStatistics.survey();assert.equal(v.fields.happiness.bins[3],20);assert.equal(v.fields.cash.n,0);assert.equal(v.fields.hunger.bins[0],20);assert(e.guestStatistics.demandBias({type:28},v)>0);assert(e.guestStatistics.demandBias({cat:'gentle'},v)>0);
    p.api.state.guestStatistics=false;assert.equal(e.guestStatistics.demandBias({type:28},v),0);assert.equal(e.guestStatistics.survey(),null);
});
check('local network checks reciprocal height-compatible edges and rejects queues and ghosts',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;
    let a=e.pathNetworkAnalysis.inspect({x:5,y:6},16);assert.equal(a.nodes,7);
    function path(edges,z=16,queue=false,ghost=false){return {type:'footpath',baseZ:z,edges,isQueue:queue,isGhost:ghost,slopeDirection:null};}
    p.setTile(6,6,[path(4)]);e.pathNetworkAnalysis.reset();assert.equal(e.pathNetworkAnalysis.inspect({x:5,y:6},16).nodes,3);
    p.setTile(6,6,[path(5,32),path(5,16,true),path(5,16,false,true)]);e.pathNetworkAnalysis.reset();assert.equal(e.pathNetworkAnalysis.inspect({x:5,y:6},16).nodes,3);
    p.api.state.pathNetworkAnalysis=false;assert.equal(e.pathNetworkAnalysis.siteBias({anchor:{x:5,y:6}},16),0);
});
check('throughput requires two observed low intervals and independent current price complaints',()=>{
    const r={id:9,type:0,buildDate:1,name:'Test ride',classification:'ride',status:'open',price:[20],totalCustomers:10},p=sandbox(testBuild,{rides:[r]}),e=p.env.__testEngines;
    e.throughputAnalysis.pump();p.dt.ticksElapsed+=512;r.totalCustomers+=12;e.throughputAnalysis.pump();
    p.dt.ticksElapsed+=512;r.totalCustomers++;e.throughputAnalysis.pump();
    assert(!e.throughputAnalysis.advice(r,0,{bad:{9:3}}));
    p.dt.ticksElapsed+=512;r.totalCustomers++;e.throughputAnalysis.pump();
    assert(e.throughputAnalysis.advice(r,0,{bad:{9:3}}));assert(!e.throughputAnalysis.advice(r,0,{bad:{9:1}}));assert(!e.throughputAnalysis.advice(r,1,{bad:{9:3}}));
    r.price=[19];assert(!e.throughputAnalysis.advice(r,0,{bad:{9:3}}));e.throughputAnalysis.pump();
    p.api.state.throughputAnalysis=false;assert(!e.throughputAnalysis.advice(r,0,{bad:{9:3}}));
});
check('verified contextual evidence is persistent and deduped without replacing existing learning',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,d=layout([1,4,5,6,7,8,7,5]),r={id:7,type:0,mode:0,flags:2,status:'open',excitement:800,intensity:600,nausea:300,highestDropHeight:12,numDrops:2,maxSpeed:30,maxNegativeVerticalGs:-.5};
    const before=e.globalMemory.snapshot(),steps=[{x:5,y:6,z:16}];
    assert(e.intelligenceEvidence.observe(r,d,steps,'player'));assert(!e.intelligenceEvidence.observe(r,d,steps,'player'));
    assert.equal(e.intelligenceEvidence.read().rows.length,1);equal(e.globalMemory.snapshot(),before);
    r.flags=0;assert(!e.intelligenceEvidence.observe(r,d,steps,'player'));r.flags=2;p.api.state.dry=true;assert(!e.intelligenceEvidence.observe(r,d,steps,'player'));
    p.api.state.dry=false;p.api.state.globalLearning=false;assert(!e.intelligenceEvidence.observe(r,d,steps,'player'));
    const shared=clone(p.sharedStorage);e.knowledgeWindow.openIntelligence();const w=p.windows[0];assert.equal(w.findWidget('knowledgeView').selectedIndex,7);assert(w.findWidget('knowledgeList').items.flat().join(' ').includes('Ride Stat Requirements'));for(let i=0;i<6;i++)w.findWidget('knowledgeNext').onClick();assert(w.findWidget('knowledgeList').items.flat().join(' ').includes('Retained contextual observations: 1'));
    equal(p.sharedStorage,shared);assert.equal(p.actions.length,0);
});
// v0.23.0 spatial intelligence and successful-coaster mix.
check('XYZ occupancy permits raised/crossing and dry sunken volumes while rejecting overlap, water, rights and height violations',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;
    const g={type:'surface',baseZ:128,waterHeight:0,slope:0,hasOwnership:true,hasConstructionRights:true};
    const track={type:'track',baseZ:128,clearanceZ:176,isGhost:false};
    const path={type:'footpath',baseZ:208,clearanceZ:240,isGhost:false};
    const c=e.spatialAwareness.observe({x:4,y:4},[g,track,path]);
    assert(!e.constructionSpace.volume(c,128,48,false));
    assert(e.constructionSpace.volume(c,240,48,false));
    assert(e.constructionSpace.volume(c,64,48,false));
    assert(!e.constructionSpace.volume(c,8,48,false));
    assert(!e.constructionSpace.volume(c,2000,48,false));
    assert(!e.constructionSpace.volume(c,240,48,false,true));
    const wet=e.spatialAwareness.observe({x:4,y:4},[{...g,waterHeight:160}]);
    assert(!e.constructionSpace.volume(wet,64,48,false));
    assert(e.constructionSpace.volume(wet,160,48,false));
    const rights=e.spatialAwareness.observe({x:4,y:4},[{...g,hasOwnership:false}]);
    assert(e.constructionSpace.volume(rights,176,48,false));assert(!e.constructionSpace.volume(rights,176,32,true));
    const unknown=e.spatialAwareness.observe({x:4,y:4},[g,{type:'track',baseZ:128}]);
    assert(!e.constructionSpace.volume(unknown,240,48,false));
    const layers=e.constructionSpace.layers(c,128,48);
    assert(layers.some(z=>z<128)&&layers.some(z=>z>=240));
});
check('XYZ survey sees usable raised layers even when every sampled surface tile is occupied',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines;
    const origin={x:15,y:15},g={type:'surface',baseZ:112,waterHeight:0,slope:0,hasOwnership:true,hasConstructionRights:true};
    p.map.getTile=()=>({elements:[g,{type:'track',baseZ:112,clearanceZ:160,isGhost:false}]});
    const result=e.constructionSpace.opportunity({origin,dir:0,z:112});
    assert.equal(result.level,0);assert(result.raised>0&&result.sunken>0&&result.crossing>0&&result.score>0);
    e.spaceAtlas.atlasObserve(origin,p.map.getTile().elements);
    const sector=e.spaceAtlas.spaceAtlas.sectors['1,1'];assert(sector.cells['15,15'].occupied.length===1);
    equal(sector.cells['15,15'],e.spatialAwareness.live(origin));
    assert.equal(p.actions.length,0);
});
check('actual proposed track sample distinguishes stacked paths/tracks and relative terrain levels',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines;
    const g={type:'surface',baseZ:112,waterHeight:0,slope:0,hasOwnership:true,hasConstructionRights:true};
    p.map.getTile=()=>({elements:[g,{type:'footpath',baseZ:112,clearanceZ:144,isGhost:false}]});
    const d={steps:[{parts:[{x:0,y:0,z:-64},{x:0,y:0,z:64},{x:0,y:0,z:0}]}]};
    const u=e.constructionSpace.routeUsage(d,{x:10,y:10},0,112);
    equal(u,{sampled:3,level:0,raised:1,sunken:1,water:0,crossing:2,blocked:1});
});
check('coaster mix uses 1:10, 1:8 and 1:3 success targets; queue, failed test, facility and previews do not count',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;p.plugin.main();p.api.restorePark();
    for(let i=0;i<3;i++){p.api.state.profile=i;assert.equal(e.coasterMix.advice(p.api.analyse()).n,[10,8,3][i]);}
    const ride=(id,status,classification='ride')=>({id,type:15,buildDate:2,status,classification});
    p.api.state.profile=2;
    assert(!e.coasterMix.record({cat:'rollercoaster'},ride(1,'testing')));
    assert(!e.coasterMix.record({cat:'rollercoaster'},ride(1,'closed')));
    assert(!e.coasterMix.record({cat:'shop'},ride(2,'open','stall')));
    p.api.state.dry=true;assert(!e.coasterMix.record({cat:'gentle'},ride(3,'open')));p.api.state.dry=false;
    for(let i=10;i<16;i++)assert(e.coasterMix.record({cat:'gentle'},ride(i,'open')));
    const prior=e.coasterMix.advice(p.api.analyse());assert(prior.due&&prior.boost>1&&prior.coasters===0);
    const a={};assert(e.coasterMix.record({cat:'rollercoaster'},ride(20,'open'),a));assert(a.mixCounted);
    assert(!e.coasterMix.record({cat:'rollercoaster'},ride(20,'open'),a));
    assert(!e.coasterMix.record({cat:'rollercoaster'},ride(20,'open'),{}));
    let after=e.coasterMix.advice(p.api.analyse());assert.equal(after.count,7);assert.equal(after.coasters,1);assert(after.boost<prior.boost);
    p.api.persistPark();p.api.state.coasterSlots={pending:0,other:{}};p.api.state.storageLoaded=false;p.api.restorePark();
    after=e.coasterMix.advice(p.api.analyse());assert.equal(after.coasters,1);assert.equal(after.count,7);
    p.fire('map.change');assert(!p.api.state.coasterSlots.opened);
});
check('verified closed freefall without ratings is scheduled for a native test, never opened directly',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r}=f;r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;
    const a=p.api.state.ownedRides[r.id];assert(e.rideLifecycle.testEligible(a,r));
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.action==='ridesetstatus'&&plan.args.status===2,JSON.stringify(plan));
    e.maintenanceExecutor.runMaintenance(plan);assert.equal(r.status,'testing');assert.equal(a.lifecycleTests,1);
    assert(!p.actions.some(x=>x[0]==='execute'&&x[1]==='ridesetstatus'&&x[2].status===1));
});
check('normal closed ride native test rejections are capped and remain visible; no automatic demolition',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r}=f;r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;
    const a=p.api.state.ownedRides[r.id],query=p.ctx.queryAction;
    p.ctx.queryAction=(act,args,cb)=>act==='ridesetstatus'?cb({error:1,errorMessage:'mock test unavailable'}):query(act,args,cb);
    for(let i=0;i<3;i++){
        const plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===2);
        e.maintenanceExecutor.runMaintenance(plan);p.dt.ticksElapsed+=180;
    }
    assert.equal(a.lifecycleTests,3);assert(!e.rideLifecycle.testEligible(a,r));assert.equal(r.status,'closed');
    assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
    assert(p.api.state.trace.some(x=>x.includes('three native test attempts exhausted')));
    assert(!p.actions.some(x=>x[1]==='ridedemolish'));
});
check('unknown freefall crash with proven own track gets one empty diagnostic retest, then remains protected on repeat',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r,car}=f;car.trackLocation=null;f.fireCrash(null);
    const x=p.parkStorage[incidentKey].rides[r.id];assert.equal(x.cause,'unknown');
    f.step('close');f.step('reset');f.step('test');
    assert.equal(r.status,'testing');assert(p.parkStorage[incidentKey].rides[r.id].diagnosed);
    p.dt.ticksElapsed+=300;f.fireCrash(null);f.step('close');f.step('reset');
    assert(!e.incidentRecovery.plan());assert.equal(p.parkStorage[incidentKey].rides[r.id].stage,'manual');
    assert(e.incidentRecovery.holds(r.id));assert(!p.actions.some(a=>a[1]==='ridedemolish'||a[1]==='ridesetstatus'&&a[2].status===1));
});
check('previously manually held unknown freefall incident is eligible once after migration, with new ratings required',()=>{
    const f=incidentPark({endpoint:true}),{p,e,r,car}=f;car.trackLocation=null;f.fireCrash(null);f.step('close');f.step('reset');
    const x=p.parkStorage[incidentKey].rides[r.id];x.stage='manual';x.note='Unknown crash cause; retained for inspection';
    e.incidentRecovery.reset();assert(e.incidentRecovery.plan().op==='test');
    f.finishTest();assert.equal(r.status,'open');assert.equal(p.parkStorage[incidentKey].rides[r.id].stage,'recovered');
});


// v0.23.1 context-aware source, live owned-space guard, queue placement and quality renovation.
check('custom-first strategy considers reference ratings, scenario restrictions, cramped and roomy local environments',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines,st=e.parkState.state;
    const k={type:52,cat:'rollercoaster'},custom={library:false},good={library:true,referenceRatings:[810,650,330]},bad={library:true,referenceRatings:[250,1200,900]},adapted={...good,adapted:true};
    const site={origin:{x:18,y:18}},unknown={samples:0};
    st.trackSource=0;
    assert(e.coasterStrategy.designBias(k,custom,unknown)>e.coasterStrategy.designBias(k,bad,unknown));
    assert(e.coasterStrategy.designBias(k,good,unknown)>e.coasterStrategy.designBias(k,custom,unknown));
    assert(e.coasterStrategy.designBias(k,good,unknown)>e.coasterStrategy.designBias(k,bad,unknown));
    assert(e.coasterStrategy.referenceScore(good,{samples:4})<e.coasterStrategy.referenceScore(good,unknown));
    const roomy=e.coasterStrategy.siteBias(k,good,site,16,null);
    assert(roomy.room>=17&&roomy.score>0);
    for(let x=12;x<=24;x+=3)for(let y=12;y<=24;y+=3)p.setTile(x,y,[{type:'track',baseZ:16,clearanceZ:64,ride:88}]);
    const cramped=e.coasterStrategy.siteBias(k,good,site,16,null);
    assert(cramped.pressure>=12&&cramped.score<roomy.score);
    assert(e.coasterStrategy.siteBias(k,custom,site,16,null).score>cramped.score);
    assert(e.coasterStrategy.siteBias(k,adapted,site,16,null).score>cramped.score);
    const standard=e.coasterStrategy.designBias(k,custom,unknown)-e.coasterStrategy.designBias(k,good,unknown);
    p.flags.forbidHighConstruction=true;
    assert(e.coasterStrategy.designBias(k,custom,unknown)-e.coasterStrategy.designBias(k,good,unknown)>standard);
    p.flags.forbidHighConstruction=false;p.flags.noMoney=true;
    assert(e.coasterStrategy.designBias(k,good,unknown)>0);
    st.trackSource=1;assert(!e.coasterStrategy.adaptive());assert(!e.coasterStrategy.needsCustomComparison(k,good));
    st.trackSource=3;assert(!e.coasterStrategy.adaptive());
});
check('full land purchase is vetoed even after repeated misses if live own room exists; rights-only access remains valid',()=>{
    const f=liveDistrictFixture(),{p,e,st,root,item,profile,snapshot,tiles}=f;
    assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,false));finishBackground(f);
    const plan=e.landSearchState.readyPlan(snapshot,200000);assert(plan.steps.some(t=>t.setting===0));
    // Inject a reserved project marker to independently exercise the owned-space
    // guard after the new no-project guard; no build or acquisition may occur.
    plan.project={item,site:{anchor:root},z:root.z};
    for(let x=1;x<=6;x++)for(let y=1;y<30;y++){const es=tiles.get(x+','+y);if(es[1]&&es[1].type==='large_scenery')es.pop();}
    assert(e.landNecessity.witness([root]));
    assert.equal(e.landSearchState.readyPlan(snapshot,200000),null);
    const before=p.actions.length;e.runtimeJobs.slicedRuntime=false;
    e.landPurchaseExecutor.runLandPurchase(plan);
    assert(!p.actions.slice(before).some(a=>a[0]==='execute'&&a[1]==='landbuyrights'));
    assert(st.decision.includes('owned build volume'),st.decision);
});
check('ordinary and fast candidate queue routes favor demand-driven multi-tile queues; initial and live sizing never shrink to one by default',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines,st=e.parkState.state;st.profile=2;
    const kind=p.api.catalogKind(21),root={x:6,y:6,z:16},a=e.pathGeometry.normal(root,16),profile=e.config.accessProfile(2,200,0,p.map.size);
    const jobs=e.siteSearch.compactSites(kind,root,1,a,profile,root,[]);
    assert(jobs.length&&jobs[0].paths.filter(t=>t.queue).length>=2,JSON.stringify(jobs));
    const normal=e.siteSearch.sites(kind,root,1,a,profile,root,[]);assert(normal.length&&normal[0].paths.filter(t=>t.queue).length>=2);
    const site=n=>({paths:Array.from({length:n},()=>({queue:true}))});
    assert(e.adaptiveQueue.placementBias(kind,site(4),200)>e.adaptiveQueue.placementBias(kind,site(1),200));
    assert(e.adaptiveQueue.initialTarget(kind,0,null)>=2);
    const q=renovationPark();q.r.status='open';q.r.popularity=0;q.r.stations[0].queueTime=0;
    q.p.map.getEntity=id=>id===991?{id,ride:q.r.id,numSeats:2,nextCarOnTrain:null}:null;
    const ch=q.e.adaptiveQueue.inspect(q.r,0);assert(q.e.adaptiveQueue.target(q.r,0,ch.chain).tiles>=2);
});
check('atlas uses the straight tail of a new access corridor for several queue tiles, keeping fixed station and cached route',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines; e.parkState.state.profile=2;
    const root={x:5,y:6,z:16},pad={root,origin:{x:5,y:12},z:16,district:'test'},profile=e.config.accessProfile(2,200,0,p.map.size);
    const a=e.spaceAtlas.atlasAccess(pad,profile,1);assert(a,JSON.stringify(a));assert(a.qlen>=2,JSON.stringify(a));
    const b=e.spaceAtlas.atlasAccess(pad,profile,1);assert(b&&b.qlen===a.qlen);
    assert.equal(b.anchor.y+b.qlen,10);
});
function qualityFixture(opts={}){
    const type=opts.type||52,id=87,origin={x:opts.launch?60:22,y:15},z=16;
    const r={id,type,name:'Test Woody',classification:'ride',status:'testing',buildDate:2,mode:1,object:{identifier:'test.wood'},
        flags:2,breakdown:'none',excitement:320,intensity:120,nausea:60,isEmpty:true,guestCount:0,totalCustomers:0,totalProfit:0,vehicles:[],
        stations:[{start:{x:origin.x*32,y:origin.y*32,z},length:1,queueTime:0}]};
    const p=sandbox(testBuild,{size:opts.launch?90:45,rides:[r],park:{cash:1000000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    const slopes={6:[0,25,8],4:[25,25,16],9:[25,0,8],12:[0,-25,-8],10:[-25,-25,-16],15:[-25,0,-8],5:[60,60,32],7:[25,60,24],40:[25,-25,0],41:[25,-25,0]};
    if(opts.passThrough)Object.assign(slopes,{11:[-60,-60,-32],14:[-60,-25,-24]});
    const desc=t=>{const s=slopes[t]||[0,0,0],bank=opts.banked?({18:[0,1],44:[1,1],20:[1,0]})[t]||[0,0]:[0,0];return {type:t,beginDirection:0,endDirection:opts.mixed&&[17,43,51].includes(t)?3:t===16||opts.mixed&&[42,50].includes(t)||opts.banked&&t===44?1:0,beginBank:bank[0],endBank:bank[1],beginSlope:s[0],endSlope:s[1],beginZ:0,endZ:s[2],endX:0,endY:0,elements:[{x:0,y:0,z:0}],allowsChainLift:true};};
    p.ctx.getTrackSegment=desc;
    const seq=opts.launch?[1,0,0,0,0,0,6,7,5,5,5]:[1,...Array(9).fill(0),16,...Array(3).fill(0),16,...Array(10).fill(0),16,...Array(3).fill(0),16];
    const macro=e.trackGeometry.macro(seq,opts.powered?[5,13,23]:[],'mock original',0);macro.openEnd=!!opts.launch;
    const geo=e.trackGeometry.nextTrack({x:0,y:0,d:0,h:0,used:{},steps:[],foot:[],names:[],value:0,energy:opts.launch?500:100},macro);
    assert(geo&&(opts.launch||geo.x===0&&geo.y===0&&geo.d===0),'synthetic geometry verifies');
    const design={signature:e.layoutOriginality.trackSignature(type,geo.steps),steps:geo.steps,foot:geo.foot,station:1,hill:1,height:0,features:[],inversions:0};
    if(opts.launch){r.mode=35;design.openTrack=true;design.operatingMode=35;design.frontCount=design.steps.length;design.launchSpeed=14;}
    if(opts.passThrough){
        const rear=e.launchDesign.rearLift(geo,3,0,96);assert(rear,'mock rear geometry');
        design.steps=geo.steps.concat(rear.steps);design.foot=geo.foot.concat(rear.foot);
        design.operatingMode=r.mode=3;design.signature=e.layoutOriginality.trackSignature(type,design.steps)+'-launch-3';
    }
    if(opts.imported){design.library=true;design.nativeImport=true;design.operatingMode=1;design.stationGroups=[{index:0}];geo.steps.forEach(t=>{t.colour=0;t.flags=t.lift?1:0;t.brakeSpeed=0;t.seatRotation=4;});}
    const live=new Map(),tk=(x,y)=>x+','+y;
    function put(x,y,h,d,t,lift){live.set(tk(x,y),{x:x*32,y:y*32,z:h,direction:d,type:t,lift:!!lift});p.setTile(x,y,[{type:'track',baseZ:h,clearanceZ:h+16,ride:id,trackType:t,direction:d,isGhost:false,sequence:0,hasChainLift:!!lift,hasCableLift:false,isInverted:false,colourScheme:0,seatRotation:4}]);}
    for(const t of design.steps)put(origin.x+t.x,origin.y+t.y,z+t.z,t.dir,t.type,t.lift);
    const site={origin,dir:0,en:{x:origin.x,y:origin.y-1},ex:{x:origin.x,y:origin.y+1},design};
    p.setTile(site.en.x,site.en.y,[{type:'entrance',baseZ:z,ride:id,direction:1,isGhost:false}]);
    p.setTile(site.ex.x,site.ex.y,[{type:'entrance',baseZ:z,ride:id,direction:3,isGhost:false}]);
    p.map.getTrackIterator=(pos,idx)=>{
        let t=live.get(tk(pos.x/32,pos.y/32));if(!t)return null;
        return {get position(){return t;},get segment(){return {type:t.type};},next(){
            const s=desc(t.type),d=(t.direction+s.endDirection)%4,off=e.config.DIRS[d],n=live.get(tk(t.x/32+off[0],t.y/32+off[1]));
            if(!n||n.z!==t.z+s.endZ||n.direction!==d)return false;t=n;return true;
        }};
    };
    const q0=p.ctx.queryAction,ex0=p.ctx.executeAction;
    p.ctx.queryAction=(act,args,cb)=>act==='trackplace'&&opts.rejectType===args.trackType?cb({error:1,errorMessage:'mock replacement rejected'}):q0(act,args,cb);
    p.ctx.executeAction=(act,args,cb)=>{
        if(act==='ridesetstatus'){p.actions.push(['execute',act,clone(args)]);r.status=['closed','open','testing'][args.status];if(args.status===2){r.flags=0;r.excitement=r.intensity=r.nausea=0;}return cb({error:0,cost:0});}
        if(act==='trackremove'||act==='trackplace'){
            p.actions.push(['execute',act,clone(args)]);
            const x=args.x/32,y=args.y/32,k=tk(x,y);
            if(act==='trackremove'){assert(live.has(k));live.delete(k);p.setTile(x,y,[]);}
            else {assert(!live.has(k));put(x,y,args.z,args.direction,args.trackType,args.trackPlaceFlags&1);}
            if(opts.interrupt&&act==='trackremove')st.running=false;
            return cb({error:0,cost:0});
        }
        ex0(act,args,cb);
    };
    p.plugin.main();p.api.restorePark();st.running=true;st.profile=2;e.runtimeJobs.slicedRuntime=false;
    e.assetOwnership.recordRide({kind:{type,cat:'rollercoaster',tracked:true,advanced:true},site,z},id,5000,2,null);
    const a=st.ownedRides[id];assert(e.assetOwnership.stillOwned(a,r),e.assetOwnership.ownershipIssue(a,r));
    return {p,e,st,r,a,live};
}
check('weak woody: native closed circuit gets a compatible hill/drop renovation, verified retest and same ride opening before retirement',()=>{
    const {p,e,r,a}=qualityFixture();const before=a.fingerprint;
    assert(e.qualityRenovation.candidate(a,r),'no compatible hill/drop candidate');
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===0,JSON.stringify(plan));e.maintenanceExecutor.runMaintenance(plan);
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.action==='qualityrenovation',JSON.stringify(plan));e.maintenanceExecutor.runMaintenance(plan);
    assert(!a.repairJournal&&!a.repairProtected&&a.repairAwait&&a.fingerprint!==before,p.api.state.decision);
    assert(e.assetOwnership.stillOwned(a,r),e.assetOwnership.ownershipIssue(a,r));assert.equal(a.qualityAttempts,1);
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===2);e.maintenanceExecutor.runMaintenance(plan);
    assert.equal(r.status,'testing');p.dt.ticksElapsed+=180;assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
    r.flags=2;r.excitement=760;r.intensity=650;r.nausea=280;p.dt.ticksElapsed+=180;
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===1,JSON.stringify(plan));e.maintenanceExecutor.runMaintenance(plan);
    assert.equal(r.status,'open');assert(!p.actions.some(x=>x[1]==='ridedemolish'));assert(!a.repairAwait);
});
check('rejected renovation placement rolls back every completed native edit and retains original circuit',()=>{
    const {p,e,r,a}=qualityFixture({rejectType:12});r.status='closed';a.retire=true;a.failedRatings=[320,120,60];const before=a.fingerprint;
    assert(e.qualityRenovation.candidate(a,r));e.qualityRenovation.run({asset:a});
    assert(!a.repairJournal&&!a.repairProtected,p.api.state.decision);assert(e.assetOwnership.stillOwned(a,r));assert.equal(a.fingerprint,before);
    assert.equal(a.qualityAttempts,1);assert(!p.actions.some(x=>x[1]==='ridedemolish'));assert(p.api.state.decision.includes('restored'));
});
check('interrupted renovation retains journal and prohibits automatic demolition on next load',()=>{
    const {p,e,st,r,a}=qualityFixture({interrupt:true});r.status='closed';a.retire=true;a.failedRatings=[320,120,60];e.qualityRenovation.run({asset:a});
    assert(a.repairProtected&&a.repairJournal,p.api.state.decision);assert(p.parkStorage['autonomousParkAI.v15'].ownedRides[r.id].repairJournal);
    st.running=true;assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));assert(!p.actions.some(x=>x[1]==='ridedemolish'));
});


// v0.23.2: native chain/cable flags on flat pieces must never hold the cursor.
// VM time limits also make the regression suite itself safe to run on v0.23.1.
function isolatedLibrary(engines,ctx){
    const env={engines,context:ctx};
    vm.createContext(env);
    const src=fs.readFileSync(path.join(__dirname,'../src/construction/trackLibrary.js'),'utf8');
    vm.runInContext(src+'; var motor=createTrackLibraryMotor(engines,function(_,fn){fn();});',env,{timeout:1000});
    return env;
}
check('freeze regression: each flagged straight and mixed flag run terminates with no unsafe substitution',()=>{
    const env=isolatedLibrary({parkState:{state:{}},physics:{coasterPhysics:()=>({ok:true})}}, {});
    env.base={steps:[{}],stationGroups:[{}],sourceStationStart:0};
    for(const flags of [64,128,192]){
        env.record={format:2,mode:1,station:1,seq:[[1,0],[0,flags],[0,0],[16,0],[0,flags]]};
        assert.equal(vm.runInContext('motor.adaptLibrary({},record,base)',env,{timeout:500}),null);
        env.record.seq=[[1,0],...Array.from({length:2400},()=>[0,flags])];
        assert.equal(vm.runInContext('motor.adaptLibrary({},record,base)',env,{timeout:500}),null);
    }
});
check('all embedded native library records containing flagged straights complete adaptation scanning',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;
    const records=e.localTracks.localTracks.designs.filter(r=>r.mode===1&&r.format===2&&r.seq.slice(r.station).some(a=>a[0]===0&&(a[1]&192)));
    assert(records.length>=27);
    // Force optional replays to fail immediately: every eligible run is visited
    // including flagged pieces that a successful earlier adaptation could hide.
    const env=isolatedLibrary({parkState:{state:{}},physics:{coasterPhysics:()=>({ok:true})},
        inventory:{rideObjectsIndex:()=>({keys:{}}),catalogInventory:null,constructionInventory:()=>[]},
        trackGeometry:{descriptor:()=>null},trackMacros:{airtimeMacro:h=>({seq:Array(4+2*h).fill(4)})}}, {});
    env.base={steps:[{}],stationGroups:[{}],sourceStationStart:0};
    for(const r of records){
        env.kind={type:r.type};env.record=r;
        assert.equal(vm.runInContext('motor.adaptLibrary(kind,record,base)',env,{timeout:500}),null);
    }
    console.log('Flagged native library records exercised: '+records.length);
});
check('adaptation skips native flagged straight, then still creates a compatible hill on later eligible track',()=>{
    const {p,e}=qualityFixture();
    const env=isolatedLibrary({...e,physics:{coasterPhysics:()=>({ok:true})}},p.ctx);
    const seq=[1,...Array(9).fill(0),16,...Array(3).fill(0),16,...Array(10).fill(0),16,...Array(3).fill(0),16];
    const record={type:52,format:2,mode:1,station:1,stationStart:0,name:'synthetic native circuit',seq:seq.map((t,i)=>[t,i===1?128:0])};
    const before=JSON.stringify(record);env.kind={type:52};env.record=record;
    env.base=vm.runInContext('motor.replayLocal(kind,record)',env,{timeout:500});assert(env.base);
    const adapted=vm.runInContext('motor.adaptLibrary(kind,record,base)',env,{timeout:500});
    assert(adapted&&adapted.adapted&&adapted.library);
    assert(adapted.steps[1].lift&&env.base.steps[1].lift,'flagged lift retained');
    assert(adapted.steps.some(t=>t.type===4)&&!env.base.steps.some(t=>t.type===4));
    assert.equal(JSON.stringify(record),before);
    assert.equal(adapted.steps.length,env.base.steps.length);
    assert.equal(adapted.station,env.base.station);
});


// v0.23.3: synchronized support, telemetry renovation and site recovery.
check('Classic Mini support envelope is enforced for custom, library, terrain and final footprint; hill and deeper dry space remain legal',()=>{
    const p=sandbox(testBuild,{size:50}),e=p.env.__testEngines,mini={type:95,cat:'rollercoaster'},wood={type:52,cat:'rollercoaster'},pt={x:20,y:20};
    const g={type:'surface',baseZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true};
    const old=p.map.getTile;p.map.getTile=(x,y)=>x===20&&y===20?{elements:[g]}:old(x,y);
    assert.equal(e.topLevel.supportEnvelope(mini,g,48).support,240);
    const d={signature:'mini reverse incline test',steps:[{type:5,dir:0,x:0,y:0,z:360,parts:[{x:0,y:0,z:360}]}]};
    assert(e.topLevel.ceilingAllowed(456,48,false),'global Z allowed, local supports not');
    assert(!e.trackGeometry.designFits(d,pt,0,96,mini));
    assert(!e.trackGeometry.designFits({...d,nativeImport:true,library:true},pt,0,96,mini));
    assert(!e.buildVolume.trackFootAllowed(mini,d,pt,456,-1));
    assert(!e.terrainDesign.terrainWorldPart({origin:pt,dir:0,z:96},d.steps[0].parts[0],false,mini));
    assert(e.buildVolume.trackFootAllowed(wood,d,pt,456,-1));
    g.baseZ=272;assert(e.trackGeometry.designFits(d,pt,0,96,mini));assert(e.terrainDesign.terrainWorldPart({origin:pt,dir:0,z:96},d.steps[0].parts[0],false,mini));
    assert(e.buildVolume.trackPartFree(pt,80,undefined,mini),'dry sunken volume remains eligible');
    p.flags.forbidHighConstruction=true;assert(!e.trackGeometry.designFits(d,pt,0,96,mini));
});
check('native support refusal memory also covers generated shuttle geometry, but changes in ground invalidate it',()=>{
    const p=sandbox(testBuild,{size:50}),e=p.env.__testEngines,kind={type:95},site={origin:{x:21,y:21},dir:0};
    const d={signature:'custom shuttle',steps:[{type:5,dir:0,x:0,y:0,z:112,parts:[{x:0,y:0,z:112}]}]};
    const g={type:'surface',baseZ:16,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true};
    const old=p.map.getTile;p.map.getTile=(x,y)=>x===21&&y===21?{elements:[g]}:old(x,y);
    assert(e.trackGeometry.designFits(d,site.origin,0,16,kind));
    e.spatialFailures.rememberSupportProfile(kind,d,site,16,d.steps[0],0);
    assert(!e.trackGeometry.designFits(d,site.origin,0,16,kind));
    g.baseZ=32;assert(e.trackGeometry.designFits(d,site.origin,0,16,kind));
});
check('Resistor-like verified E 1.11/I 5.72/N .83 run selects banked repair before demolition and stores an actual retest comparison',()=>{
    const {p,e,r,a}=qualityFixture({type:99,banked:true,powered:true});r.excitement=111;r.intensity=572;r.nausea=83;
    e.telemetryJournal.record(r,a.design,{complete:true,ratings:[111,572,83],lateral:2.15,positive:2.11,negative:.07,gTicks:1823,airTicks:0,avgSpeed:13.22,maxSpeed:46.89,pairs:{'0,16':{n:20,high:14,speed:45}}});
    const diag=e.qualityRenovation.diagnosis(a,r);assert(diag.telemetry&&diag.lateralHigh&&diag.airMissing&&diag.slow&&!diag.harsh);
    const cand=e.qualityRenovation.candidate(a,r);assert(cand&&cand.role==='bank',JSON.stringify(cand&&cand.role));
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===0);e.maintenanceExecutor.runMaintenance(plan);
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.action==='qualityrenovation');e.maintenanceExecutor.runMaintenance(plan);
    assert(a.repairAwait&&!a.repairProtected&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===2);e.maintenanceExecutor.runMaintenance(plan);
    p.dt.ticksElapsed+=180;assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
    r.flags=2;r.excitement=740;r.intensity=620;r.nausea=110;p.dt.ticksElapsed+=180;
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===1);e.maintenanceExecutor.runMaintenance(plan);
    assert.equal(r.status,'open');assert.deepEqual(clone(a.qualityResults[0].before),[111,572,83]);assert.deepEqual(clone(a.qualityResults[0].after),[740,620,110]);
    assert(!p.actions.some(x=>x[1]==='ridedemolish'));
});
check('high force failed rating can choose compatible native brake, and unsupported repair remains visible instead of immediate demolition',()=>{
    let {p,e,r,a}=qualityFixture({powered:true});r.status='closed';r.excitement=111;r.intensity=1250;r.nausea=720;a.failedRatings=[111,1250,720];a.retire=true;
    const c=e.qualityRenovation.candidate(a,r);assert(c&&c.role==='brake',JSON.stringify(c&&c.role));
    let f=qualityFixture();({p,e,r,a}=f);r.status='closed';r.excitement=111;r.intensity=572;r.nausea=83;a.retire=true;a.failedRatings=[111,572,83];
    // Unsupported circuit type / mode must not be modified, and no fabricated attempt.
    r.mode=34;assert.equal(e.qualityRenovation.candidate(a,r),null);
    assert.equal(e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true),null);
    assert(a.qualityHold&&a.qualityHold.reason.includes('retained')&&!(a.qualityAttempts||0));
    e.maintenanceExecutor.runMaintenance({maintenance:true,asset:a,action:'ridedemolish',args:{ride:r.id,modifyType:0},label:'stale retirement'});
    assert(p.map.getRide(r.id)&&!p.actions.some(x=>x[0]==='execute'&&x[1]==='ridedemolish'));
});
check('confirmed demolition immediately peels own orphan queue leaves but preserves connected through path and protected live queue',()=>{
    const {p,e,st,r,a}=qualityFixture();r.status='closed';r.excitement=r.intensity=r.nausea=0;a.retire=true;
    const tiles=new Map(),tk=(x,y)=>x+','+y;
    const path=(x,y,queue,edges,ride=65535,id=r.id)=>{const v={type:'footpath',baseZ:16,clearanceZ:32,edges,isQueue:queue,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0,ride};tiles.set(tk(x,y),v);p.setTile(x,y,[v]);if(id!==null)e.assetOwnership.recordPath({x,y},16,id,v);};
    path(30,30,false,4,null,null);path(31,30,true,5);path(32,30,true,5);path(33,30,true,1);
    // Through route between two unrelated native paths can't be pruned.
    path(30,32,false,4,null,null);path(31,32,false,5);path(32,32,false,1,null,null);
    // A native live ride queue cannot be deleted even if its old ownership record is stale.
    p.map.rides.push({id:91,type:21,classification:'ride',status:'open'});path(34,34,true,0,91);
    const ex=p.ctx.executeAction;p.ctx.executeAction=(act,args,cb)=>{
        if(act!=='footpathremove')return ex(act,args,cb);
        p.actions.push(['execute',act,clone(args)]);const x=args.x/32,y=args.y/32;tiles.delete(tk(x,y));p.setTile(x,y,[]);
        for(let d=0;d<4;d++){const off=e.config.DIRS[d],v=tiles.get(tk(x+off[0],y+off[1]));if(v)v.edges&=~(1<<((d+2)%4));}
        cb({error:0,cost:0});
    };
    e.maintenanceExecutor.runMaintenance({maintenance:true,asset:a,action:'ridedemolish',args:{ride:r.id,modifyType:0},label:'Retire after diagnosis'});
    for(let i=0;i<50&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(!p.map.getRide(r.id)&&!st.busy);
    assert(!tiles.has('31,30')&&!tiles.has('32,30')&&!tiles.has('33,30'),st.decision);
    assert(tiles.has('30,30')&&tiles.has('31,32')&&tiles.has('34,34'));
    assert(st.ownedPaths['31,32:16'].orphan&&st.ownedPaths['34,34:16'].orphan);
    assert(st.decision.includes('3 removed'),st.decision);
});


check('AI-owned native import can receive verified local renovation while original station and source flags are retained',()=>{
    const {p,e,r,a}=qualityFixture({type:99,banked:true,powered:true,imported:true});r.status='closed';r.excitement=111;r.intensity=572;r.nausea=83;a.failedRatings=[111,572,83];a.retire=true;r.maxLateralGs=2.15;
    assert(e.assetOwnership.stillOwned(a,r));const c=e.qualityRenovation.candidate(a,r);assert(c&&c.role==='bank');
    e.qualityRenovation.run({asset:a});assert(a.repairAwait&&!a.repairProtected&&a.design.adapted&&a.design.nativeImport&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    assert(!p.actions.some(x=>x[1]==='ridedemolish'));
});

check('engineering geometry enriches old rating records, survives merge and drives type-specific goals',()=>{
    const {p,e,a}=qualityFixture({type:52});const d=a.design;
    const k=e.globalMemory.layoutKey(52,d);
    assert(e.globalMemory.record(52,d,[720,620,220],{source:'player'}));
    let db=e.globalMemory.snapshot();assert(db.layouts[k].geometry);
    const old=clone(db);delete old.layouts[k].geometry;
    assert(e.memoryTransfer.merge(old,db).layouts[k].geometry);
    const bad=clone(db);bad.layouts[k].geometry[4]=1001;assert.throws(()=>e.memoryTransfer.normalize(bad),/engineering geometry/);
    assert(e.coasterEngineering.profile(52).samples>=1);
    e.globalMemory.commitSnapshot(old);assert(e.globalMemory.record(52,d,[720,620,220],{source:'player'}));
    assert(e.globalMemory.snapshot().layouts[k].geometry);
    assert.equal(e.globalMemory.snapshot().observations,old.observations);
});
check('ample space and funding penalize weak woody but retain legal exploration',()=>{
    const {p,e,a}=qualityFixture({type:52});const k={type:52,cat:'rollercoaster'},d=a.design,room={sampled:25,room:23,relief:0};
    const ambitious=e.coasterEngineering.siteGate(k,d,a.site,a.z,200000,10000,room);
    assert(ambitious.ok);assert(ambitious.score<e.coasterEngineering.siteGate(k,d,a.site,a.z,15000,10000,room).score);
    assert(e.coasterEngineering.siteGate(k,d,a.site,a.z,15000,10000,room).ok);
    p.flags.forbidHighConstruction=true;assert(e.coasterEngineering.siteGate(k,d,a.site,a.z,200000,10000,room).ok);
});
check('sliced quality renovation still journals and completes the same owned ride',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';a.retire=true;a.failedRatings=[320,120,60];e.runtimeJobs.slicedRuntime=true;
    e.qualityRenovation.run({asset:a});assert(a.repairJournal);
    for(let i=0;i<100&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(a.repairAwait&&!a.repairProtected&&!a.repairJournal,p.api.state.decision);
    assert(e.assetOwnership.stillOwned(a,r));
});
check('previously verified player renovations and native drop context immediately influence engineering without retraining',()=>{
    const {p,e,a}=qualityFixture({type:99});
    const seq=[1,6,...Array(14).fill(4),9,12,...Array(14).fill(10),15,16,6,4,9,12,10,15,16];
    const track=seq.map((t,i)=>[i*32,0,16,0,t].join(':')).join('|');
    p.sharedStorage['autonomousParkAI.renovationLessons.v1']={schema:1,lessons:[{verifiedFreshRatings:true,after:{rideType:99,mode:1,track,rating:[740,650,300],openTrack:false}}]};
    p.sharedStorage['autonomousParkAI.intelligence.v1']={schema:1,rows:[{type:99,layout:'verified',rating:[740,650,300],requirements:[{metric:'highest_drop_height',actual:30,state:'measured'}]}]};
    const profile=e.coasterEngineering.profile(99);
    assert(profile.samples>=1&&profile.contextSamples===1&&profile.drop>144,JSON.stringify(profile));
    assert(e.coasterEngineering.profile(52).samples>=1,'woody family prior kept separate from native capability');
});
check('weak owned open-track coaster never receives a blind unused-spike extension',()=>{
    const {p,e,r,rows,car}=incidentPark({endpoint:true});const a=p.api.state.ownedRides[r.id];r.status='closed';r.excitement=49;r.intensity=35;r.nausea=11;
    car.status='waiting_for_passengers';a.failedRatings=[49,35,11];a.retire=true;e.runtimeJobs.slicedRuntime=false;
    assert.equal(e.qualityRenovation.candidate(a,r),null);
    assert(!p.actions.some(x=>x[1]==='ridedemolish'||x[1]==='trackplace'));
});
check('ordinary launched steel geometry prioritizes loop-bearing alternatives; unverified bare spikes no longer eligible',()=>{
    const p=sandbox(testBuild,{size:100}),e=p.env.__testEngines;
    e.parkState.state.profile=2;
    const slopes={5:[60,60,32],6:[0,25,8],7:[25,60,24],15:[-25,0,-8],40:[25,-25,0],41:[25,-25,0]};
    p.ctx.getTrackSegment=t=>{
        const q=slopes[t]||[0,0,0];
        return {type:t,beginDirection:0,endDirection:0,beginBank:0,endBank:0,beginSlope:q[0],endSlope:q[1],beginZ:0,endZ:q[2],endX:0,endY:0,
            elements:[{x:0,y:0,z:0}].concat([40,41].includes(t)?[{x:0,y:0,z:128}]:[]),allowsChainLift:true};
    };
    const kind={type:15,cat:'rollercoaster'},designs=e.launchDesign.launchAlternatives(kind,3).filter(d=>d.operatingMode===35);
    assert(designs.length,'No meaningful powered launch candidates');
    assert(designs.some(d=>d.inversions>=1),'No loops generated');
    assert(!e.launchQuality.plainSpike(designs[0]));
    assert(!designs.some(x=>e.launchQuality.plainSpike(x)));
    assert(designs.some(d=>d.inversions>=2),'No double-loop candidate');
});
check('identical ratings from verified new local run complete the quality retest',()=>{
    const {p,e,r,a}=qualityFixture();const v=[320,120,60];p.dt.ticksElapsed=700;
    a.repairAwait={before:v,started:500,kind:'quality',testAttempts:1,solution:'test unchanged results',priorSignature:a.design.signature};
    e.telemetryJournal.record(r,a.design,{complete:true,mode:r.mode,ratings:v});
    assert(e.telemetryJournal.freshFor(r,a.design,500,v));
    assert(!e.telemetryJournal.freshFor(r,a.design,701,v));
    assert(!e.telemetryJournal.freshFor({...r,mode:35},a.design,500,v));
    assert(!e.telemetryJournal.freshFor(r,{...a.design,steps:a.design.steps.slice(1)},500,v));
    e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(!a.repairAwait&&a.qualityResults.length===1);
    equal(a.qualityResults[0].before,a.qualityResults[0].after);
});
check('teacher controls use native measured geometry and backup preserves contextual lessons',()=>{
    const {p,e,r,a,st}=qualityFixture();r.status='testing';
    const result=e.trainingAcademy.mark(r,'reject');assert(result.includes('Rejected'),result);
    const v=e.trainingAcademy.assess(r.type,a.design);assert(v.reject,JSON.stringify(v));
    const backup=e.globalMemory.snapshot();assert.equal(backup.teachings.length,1);
    assert.equal(e.memoryTransfer.merge(backup,backup).teachings.length,1);
    p.flags.forbidHighConstruction=true;assert(!e.trainingAcademy.assess(r.type,a.design).reject);
    p.flags.forbidHighConstruction=false;
    const begin=e.trainingAcademy.begin(r);assert(begin.includes('AI paused'),begin);assert(!st.running&&e.trainingAcademy.active());
    assert(e.trainingAcademy.finish().includes('Change the track'));assert(e.trainingAcademy.active());
    assert(e.trainingAcademy.cancel().includes('cancelled'));assert(!e.trainingAcademy.active()&&st.running);
    e.trainingWindow.open();assert(p.windows.at(-1).findWidget('learn')&&p.windows.at(-1).findWidget('finish'));
});
check('teacher renovation finishes only after changed geometry and fresh measured result',()=>{
    const {p,e,r,a,live}=qualityFixture();assert(e.trainingAcademy.begin(r).includes('AI paused'));
    r.flags=0;r.excitement=r.intensity=r.nausea=0;e.trainingAcademy.pump();
    const t=[...live.values()].find(x=>x.type===0);t.type=99;
    p.map.getTile(t.x/32,t.y/32).elements.find(x=>x.type==='track').trackType=99;
    assert(e.trainingAcademy.finish().includes('Change the track'));
    r.flags=2;r.excitement=680;r.intensity=550;r.nausea=180;
    const finish=e.trainingAcademy.finish();assert(finish.includes('Improved design learned'),finish);
    const lessons=e.globalMemory.snapshot().teachings;assert.equal(lessons.length,2);
    assert(lessons.some(v=>v.label==='learn'&&v.from));assert(lessons.some(v=>v.label==='reject'));
    assert(!e.trainingAcademy.active()&&e.parkState.state.running);assert(finish.includes('AI resumed'));
});
// v0.25.1: preserve teacher sessions while mutable native metadata drifts.
function teachChange(p,r,live){
    const t=[...live.values()].find(x=>x.type===0);t.type=99;
    p.map.getTile(t.x/32,t.y/32).elements.find(x=>x.type==='track').trackType=99;
}
function teacherResult(r){
    r.flags=2;r.excitement=528;r.intensity=661;r.nausea=285;
}
check('teacher session accepts build date, vehicle and name changes during renovation',()=>{
    const {p,e,r,live}=qualityFixture();r.excitement=49;r.intensity=35;r.nausea=11;
    assert(e.trainingAcademy.begin(r).includes('AI paused'));
    r.buildDate++;r.object={identifier:'new.vehicle'};r.name='Renovated coaster';
    r.flags=0;r.excitement=r.intensity=r.nausea=0;teachChange(p,r,live);e.trainingAcademy.pump();
    assert(e.trainingAcademy.active().cleared&&!e.trainingAcademy.active().invalidated);
    teacherResult(r);const msg=e.trainingAcademy.finish(r);assert(msg.includes('Improved design learned'),msg);
    const rows=e.globalMemory.snapshot().teachings;assert.equal(rows.length,2);
    equal(rows.find(x=>x.label==='reject').ratings,[49,35,11]);equal(rows.find(x=>x.label==='learn').ratings,[528,661,285]);
});
function legacyLesson(cleared){
    const f=qualityFixture(),{p,e,r,live,st}=f;r.excitement=49;r.intensity=35;r.nausea=11;
    assert(e.trainingAcademy.begin(r).includes('AI paused'));
    const key='autonomousParkAI.trainingAcademy.session.v1',saved=clone(p.parkStorage[key]);
    delete saved.tracking;delete saved.rideName;delete saved.resumeAfter;saved.cleared=cleared;p.parkStorage[key]=saved;
    st.generation++;r.buildDate++;teachChange(p,r,live);teacherResult(r);
    return f;
}
check('existing v0.25.0 teaching session recovers the original baseline after deliberate confirmation',()=>{
    const {p,e,r}=legacyLesson(true);
    const first=e.trainingAcademy.finish(r);assert(first.includes('click Finish + learn again'),first);
    assert(e.trainingAcademy.active());assert(!e.globalMemory.snapshot().teachings);
    const second=e.trainingAcademy.finish(r);assert(second.includes('Improved design learned'),second);
    const rows=e.globalMemory.snapshot().teachings;equal(rows.find(x=>x.label==='reject').ratings,[49,35,11]);equal(rows.find(x=>x.label==='learn').ratings,[528,661,285]);
});
check('legacy recovery preserves baseline when fresh test evidence was missed; another retest completes it',()=>{
    const {p,e,r}=legacyLesson(false);
    assert(e.trainingAcademy.finish(r).includes('click Finish + learn again'));
    assert(e.trainingAcademy.finish(r).includes('Waiting for evidence'));assert(e.trainingAcademy.active());
    r.flags=0;r.excitement=r.intensity=r.nausea=0;e.trainingAcademy.pump();
    teacherResult(r);assert(e.trainingAcademy.finish(r).includes('Improved design learned'));
});
check('teacher lifetime events prevent learning from a reused ride ID; failed deletion does not invalidate',()=>{
    const {p,e,r,live}=qualityFixture();r.excitement=49;assert(e.trainingAcademy.begin(r).includes('AI paused'));
    p.fire('action.execute',{action:'ridedemolish',args:{ride:r.id,modifyType:0},result:{error:1}});
    assert(!e.trainingAcademy.active().invalidated);
    p.fire('action.execute',{action:'ridedemolish',args:{ride:r.id,modifyType:1},result:{error:0}});
    assert(!e.trainingAcademy.active().invalidated);
    p.fire('action.execute',{action:'ridedemolish',args:{ride:r.id,modifyType:0},result:{error:0}});
    assert(e.trainingAcademy.active().invalidated);
    p.fire('action.execute',{action:'ridecreate',args:{rideType:r.type},result:{error:0,ride:r.id}});
    teachChange(p,r,live);teacherResult(r);
    assert(e.trainingAcademy.finish(r).includes('Baseline retained'));assert(!e.globalMemory.snapshot().teachings);
});
check('finish rejects the wrong selected ride without ending the active teacher session',()=>{
    const {p,e,r}=qualityFixture();assert(e.trainingAcademy.begin(r).includes('AI paused'));
    assert(e.trainingAcademy.finish({...r,id:r.id+1}).includes('Select the original'));
    assert(e.trainingAcademy.active());
});
check('teacher finish resumes previous automation only after durable lesson; manual pause survives',()=>{
    const {p,e,r,live,st}=qualityFixture();st.running=false;
    assert(e.trainingAcademy.begin(r).includes('AI paused'));assert(!e.trainingAcademy.active().resumeAfter);
    r.flags=0;teachChange(p,r,live);e.trainingAcademy.pump();teacherResult(r);
    const msg=e.trainingAcademy.finish(r);assert(msg.includes('AI stays stopped'),msg);assert(!st.running&&!e.trainingAcademy.active());
});
check('teacher save failure never resumes automation or clears the baseline',()=>{
    const {p,e,r,live,st}=qualityFixture();assert(st.running);assert(e.trainingAcademy.begin(r).includes('AI paused'));
    r.flags=0;teachChange(p,r,live);e.trainingAcademy.pump();teacherResult(r);
    const set=p.ctx.sharedStorage.set;p.ctx.sharedStorage.set=()=>{throw new Error('test write failure');};
    const msg=e.trainingAcademy.finish(r);assert(msg.includes('Teaching not finished'),msg);
    assert(!st.running&&e.trainingAcademy.active());p.ctx.sharedStorage.set=set;
    assert(e.trainingAcademy.finish(r).includes('AI resumed'));assert(st.running&&!e.trainingAcademy.active());
});
check('Learn design neither pauses running AI nor starts intentionally stopped AI',()=>{
    const {p,e,r,st}=qualityFixture();teacherResult(r);assert(st.running);
    assert(e.trainingAcademy.mark(r,'learn').includes('Learned'));assert(st.running);
    st.running=false;assert(e.trainingAcademy.mark(r,'learn').includes('Learned'));assert(!st.running);
});
check('launch diversity counts native coaster modes and keeps ordinary circuits competitive in every profile',()=>{
    const p=sandbox(testBuild,{rides:[{id:1,type:15,classification:'ride',mode:35},{id:2,type:19,classification:'ride',mode:23},{id:3,type:15,classification:'ride',mode:2},{id:4,type:52,classification:'ride',mode:1},{id:5,type:21,classification:'ride',mode:4}]});
    const e=p.env.__testEngines,k={type:15,cat:'rollercoaster'},launch={openTrack:true,operatingMode:35},normal={openTrack:false,operatingMode:1};
    const mix=e.launchQuality.portfolio();equal(mix,{launch:3,circuit:1});
    for(let i=0;i<3;i++){e.parkState.state.profile=i;assert(e.launchQuality.varietyBias(k,launch,mix)<e.launchQuality.varietyBias(k,normal,mix));}
    assert(e.launchQuality.varietyBias(k,launch,{launch:0,circuit:4})>e.launchQuality.varietyBias(k,launch,mix));
    assert.equal(e.launchQuality.varietyBias({type:42,cat:'rollercoaster'},launch,mix),0);
});
check('explicit teacher lesson remains scoped to ride type and operating family, not all coasters',()=>{
    const {p,e,r,a}=qualityFixture({type:15});teacherResult(r);
    assert(e.trainingAcademy.mark(r,'learn').includes('Learned'));
    assert(e.trainingAcademy.assess(r.type,a.design).score>0);
    assert.equal(e.trainingAcademy.assess(19,a.design).score,0);
    const swing={...a.design,openTrack:true,operatingMode:35,frontCount:a.design.steps.length};
    assert.equal(e.trainingAcademy.assess(r.type,swing).score,0);
});
check('ordinary shortlist retains a conventional course even when launches top the scores',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,k={type:15,cat:'rollercoaster',advanced:true,tracked:true};
    const options=[1,2,3].map((n)=>({design:{openTrack:true,operatingMode:35,foot:Array(n).fill({x:0,y:0,z:0}),steps:[]},score:180-n,novelty:10}));
    const circuit={design:{openTrack:false,operatingMode:1,foot:Array(9).fill({x:0,y:0,z:0}),steps:[]},score:70,novelty:20};
    options.push(circuit);
    assert(e.designShortlist.designShortlist(k,options,1,0).includes(circuit));
});
check('confirmed learning cannot restart a failed scenario',()=>{
    const {p,e,r,live,st}=qualityFixture();assert(e.trainingAcademy.begin(r).includes('AI paused'));
    r.flags=0;teachChange(p,r,live);e.trainingAcademy.pump();teacherResult(r);
    p.env.scenario.status='failed';
    const msg=e.trainingAcademy.finish(r);assert(msg.includes('AI could not resume'),msg);
    assert(!st.running&&!e.trainingAcademy.active());
});
if(process.env.PARK_AI_ACTUAL_PARK_STORAGE)check('actual Forest save: unchanged Spawn of Combustor retest has verifiable journal',()=>{
    const raw=JSON.parse(fs.readFileSync(process.env.PARK_AI_ACTUAL_PARK_STORAGE,'utf8').replace(/\0+$/,''));
    const src=raw['Autonomous Park AI'].autonomousParkAI,owned=src.v15.ownedRides['10'],j=src.telemetryJournal.v1;
    const p=sandbox(testBuild),e=p.env.__testEngines;p.dt.ticksElapsed=120532;
    p.parkStorage['autonomousParkAI.telemetryJournal.v1']=j;
    const r={id:10,type:15,mode:35};
    const run=e.telemetryJournal.freshFor(r,owned.design,owned.repairAwait.started,owned.repairAwait.before);
    assert(run&&run.tick===108948,JSON.stringify(run));assert.deepEqual(clone(run.data.ratings),[49,35,11]);
    assert(e.launchQuality.plainSpike(owned.design));
    if(process.env.PARK_AI_TRAINING_JSON){
        const global=JSON.parse(fs.readFileSync(process.env.PARK_AI_TRAINING_JSON,'utf8')).autonomousParkAI.globalLearning.v1;
        p.sharedStorage['autonomousParkAI.globalLearning.v1']=global;
        const q=e.coasterEngineering.estimate({type:15,cat:'rollercoaster'},owned.design);assert(q.reject,JSON.stringify(q));
    }
});
check('forward launch redesign retains ride and station, quotes new launch speed and queues retest',()=>{
    const {p,e,r,a}=qualityFixture({type:15,launch:true});r.status='closed';r.excitement=49;r.intensity=35;r.nausea=11;
    a.failedRatings=[49,35,11];a.retire=true;e.runtimeJobs.slicedRuntime=true;
    const c=e.qualityRenovation.candidate(a,r);
    assert(c&&c.role==='redesign'&&c.design.inversions>=1,JSON.stringify(c&&c.role));
    e.qualityRenovation.run({asset:a});
    for(let i=0;i<500&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(a.repairAwait&&!a.repairProtected&&a.design.inversions>=1&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    assert(p.actions.some(x=>x[0]==='execute'&&x[1]==='ridesetsetting'&&x[2].setting===4&&x[2].value>14));
    assert(!p.actions.some(x=>x[1]==='ridedemolish'||x[1]==='trackremove'&&x[2].x===r.stations[0].start.x&&x[2].y===r.stations[0].start.y));
});
check('native launch setting quote rejection rolls back original course and keeps ride',()=>{
    const {p,e,r,a}=qualityFixture({type:15,launch:true});r.status='closed';r.excitement=49;r.intensity=35;r.nausea=11;
    a.failedRatings=[49,35,11];a.retire=true;e.runtimeJobs.slicedRuntime=true;
    const before=a.fingerprint,query=p.ctx.queryAction;
    p.ctx.queryAction=(act,args,cb)=>act==='ridesetsetting'?cb({error:1,errorMessage:'mock native setting rejected'}):query(act,args,cb);
    assert(e.qualityRenovation.candidate(a,r));
    e.qualityRenovation.run({asset:a});
    for(let i=0;i<500&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(!a.repairAwait&&!a.repairProtected&&!a.repairJournal&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    assert.equal(a.fingerprint,before);assert.equal(a.design.launchSpeed,14);
});
check('station-preserving whole-course renovation can replace unequal piece counts with verified rollback journal',()=>{
    const {p,e,r,a}=qualityFixture({mixed:true});r.status='closed';a.retire=true;a.failedRatings=[100,120,60];e.runtimeJobs.slicedRuntime=true;
    const k=e.inventory.catalogKind(a.type),entry=e.designCache.repairDesigns(k,1,a.id,a.design.signature),oldCount=a.design.steps.length;
    let candidate=null;
    for(let i=0;i<8;i++){const d=e.compactDesign.compactConcaveLayout(k,{station:1,h:4+i%3,airHeight:2,hand:i%2,tight:true,offset:1+i%3,extra:i%2});if(d)entry.items.push(d);}
    assert(entry.items.length,'no generated synthetic redesign');
    // Simulate exhausted local recipes without pretending that native edits were attempted.
    for(let i=0;i<160;i++){candidate=e.qualityRenovation.candidate(a,r);if(!candidate||candidate.role==='redesign')break;(a.qualityTried||(a.qualityTried={}))[candidate.ident]=true;}
    assert(candidate&&candidate.role==='redesign','no compatible whole-course candidate');
    assert(candidate.next.length!==candidate.old.length);
    e.qualityRenovation.run({asset:a});
    for(let i=0;i<500&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(a.repairAwait&&!a.repairProtected&&a.design.steps.length!==oldCount&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    assert(!p.actions.some(x=>x[1]==='ridedemolish'||x[1]==='trackremove'&&x[2].x===r.stations[0].start.x&&x[2].y===r.stations[0].start.y));
});

// Role-aware native portal clearance; height units are world Z (8 per native step).
function portalFixture(){
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines,tiles=new Map(),old=p.map.getTile;
    p.map.getTile=(x,y)=>tiles.has(x+','+y)?{elements:tiles.get(x+','+y)}:old(x,y);
    const set=(pt,baseZ,opts={},elements=[])=>{tiles.set(pt.x+','+pt.y,[{type:'surface',baseZ,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true,...opts},...elements]);e.mapSurvey.tileCache=null;};
    return {p,e,set};
}
check('underground portal widths use separate native entrance 56, exit 40 and station/path 32 Z clearance',()=>{
    const {e,set}=portalFixture(),t={x:12,y:12},z=128;
    assert.equal(e.buildVolume.portalHeight(false),56);assert.equal(e.buildVolume.portalHeight(true),40);
    set(t,z+32);assert(e.buildVolume.stationSpace(t,z));assert(e.pathGeometry.pathSpace(t,z,true));assert(!e.buildVolume.portalSpace(t,z,false));assert(!e.buildVolume.portalSpace(t,z,true));
    set(t,z+40);assert(e.buildVolume.portalSpace(t,z,true));assert(!e.buildVolume.portalSpace(t,z,false));
    set(t,z+56);assert(e.buildVolume.portalSpace(t,z,false));assert(e.buildVolume.portalSpace(t,z,true));
    assert(e.buildVolume.portalIssue(t,z+8,false).includes('insufficient underground headroom'));
});
check('portal clearance considers slope corners, water decks, land rights, map limits and scenario height',()=>{
    const {p,e,set}=portalFixture(),t={x:12,y:12},z=128,b=e.buildVolume;
    set(t,z-16,{slope:1});assert(b.portalSpace(t,z,false));assert(!b.portalSpace(t,z-8,true));
    set(t,z+48,{slope:1});assert(!b.portalSpace(t,z,false));assert(b.portalSpace(t,z,true));
    set(t,z-32,{waterHeight:z});assert(b.portalSpace(t,z,false));assert(!b.portalSpace(t,z-8,true));
    set(t,z+64,{waterHeight:z+80});assert(!b.portalSpace(t,z,false));
    set(t,z,{hasOwnership:false,hasConstructionRights:true});assert(!b.portalSpace(t,z+64,true));
    set(t,z);assert(!b.portalSpace(t,1960,true));assert(b.portalSpace(t,1952,false));
    p.flags.forbidHighConstruction=true;
    assert(!b.portalSpace(t,z+96,false));assert(b.portalSpace(t,z+96,true));
});
check('a shared 32 Z path may fit below overhead track while entrance cannot; portal volumes allow exact boundary',()=>{
    const {e,set}=portalFixture(),t={x:12,y:12},z=128;
    set(t,z,{},[{type:'track',baseZ:z+40,clearanceZ:z+80,ride:72,isGhost:false}]);
    assert(e.pathGeometry.pathSpace(t,z,true));assert(e.buildVolume.portalSpace(t,z,true));assert(!e.buildVolume.portalSpace(t,z,false));
    set(t,z,{},[{type:'track',baseZ:z+56,clearanceZ:z+96,ride:72,isGhost:false}]);assert(e.buildVolume.portalSpace(t,z,false));
});
check('site access checks each station role and rejects invalid primary or secondary entrance with specific reason',()=>{
    const {e,set}=portalFixture(),z=128,en={x:12,y:12},ex={x:12,y:14},en2={x:20,y:12},ex2={x:20,y:14};
    set(en,z+64);set(ex,z+40);set(en2,z+48);set(ex2,z+64);
    const pair={en,ex,station:0},job={...pair,paths:[],portals:[pair,{en:en2,ex:ex2,station:1}]};
    assert(e.verification.portalConflict(job,z).includes('Station 1 | Entrance 20,12'));
    assert(e.verification.accessConflict(job,z).includes('requires 56 Z clearance'));
    set(en2,z+64);assert.equal(e.verification.portalConflict(job,z),null);
    assert.equal(e.verification.accessConflict(job,z),null);
    set(en,z+40);assert.equal(e.rideAccess.attachExtraStations(pair,null,z,null,null,null),null);
    set(en,z+64);assert.equal(e.rideAccess.attachExtraStations(pair,null,z,null,null,null),pair);
});
check('space atlas invalidates cached underground entrance when its roof becomes too low, without banning accessible queue',()=>{
    const {p,e,set}=portalFixture();e.parkState.state.profile=2;
    const root={x:5,y:6,z:16},pad={root,origin:{x:5,y:12},z:16,district:'test'},profile=e.config.accessProfile(2,200,0,p.map.size),en={x:5,y:11};
    set(en,80);assert(e.spaceAtlas.atlasAccess(pad,profile,1));
    set(en,64);assert(e.pathGeometry.empty(en,16));assert.equal(e.spaceAtlas.atlasAccess(pad,profile,1),null);
    set(en,80);assert(e.spaceAtlas.atlasAccess(pad,profile,1));
});
check('stale too-low entrance aborts construction before ride creation, spending or terrain edits',()=>{
    const {p,e,set}=portalFixture(),plan=mockConstruction(p);
    assert(plan.site.en);set(plan.site.en,plan.z+48);
    const before=p.actions.length;e.constructionExecutor.runConstruction(plan);
    assert.equal(p.actions.length,before);
    assert(p.api.state.decision.includes('Entrance')&&p.api.state.decision.includes('requires 56 Z clearance'),p.api.state.decision);
});

// v0.26.0: the route generator uses native-style mock descriptors and actual
// production engines, not hand-authored finished designs or fake native ratings.
function composerFixture(opts={}){
    const p=sandbox(testBuild,{size:96,park:{cash:1000000},...opts}), e=p.env.__testEngines;
    p.ctx.getTrackSegment=t=>{
        const s=({6:[0,25,8],4:[25,25,16],9:[25,0,8],12:[0,-25,-8],10:[-25,-25,-16],15:[-25,0,-8]})[t]||[0,0,0];
        const bank=({18:[0,1],44:[1,1],22:[1,1],20:[1,0],19:[0,2],45:[2,2],23:[2,2],21:[2,0]})[t]||[0,0];
        const dir=[16,42,50,44,22].includes(t)?1:[17,43,51,45,23].includes(t)?3:0;
        const wide=dir&&![50,51].includes(t)?([16,17,22,23].includes(t)?2:1):0,hand=dir===1?1:-1,elements=[{x:0,y:0,z:0}];
        for(let j=1;j<=wide;j++)elements.push({x:-32*j,y:0,z:0});
        for(let j=1;j<=wide;j++)elements.push({x:-32*wide,y:hand*32*j,z:0});
        return {type:t,beginDirection:0,endDirection:dir,beginBank:bank[0],endBank:bank[1],beginSlope:s[0],endSlope:s[1],beginZ:0,endZ:s[2],endX:-32*wide,endY:32*hand*wide,elements,allowsChainLift:true};
    };
    if(opts.sharedData)Object.assign(p.sharedStorage,clone(opts.sharedData));
    p.plugin.main();p.api.restorePark();const st=e.parkState.state;st.profile=2;st.trackSource=3;
    const kind=type=>({type,cat:'rollercoaster',name:'type '+type,advanced:true,dynamicNative:true,tracked:true,flat:true,estimate:15000});
    return {p,e,st,kind};
}
check('creative course composer produces distinct closed, legal, energetic native-descriptor routes from woody, junior, mini and mouse inventories without steel',()=>{
    const {e,kind}=composerFixture();
    for(const type of [99,4,95,54,94]){
        const k=kind(type),out=e.courseComposer.options(k,10000000);
        assert(out.length>=3, type+' candidates '+out.length);
        const metrics=out.map(d=>e.courseQuality.courseStats(d.steps));
        assert(new Set(out.map(d=>d.signature)).size>=3);
        assert(new Set(metrics.map(m=>m.turnKey+':'+m.dropUnits.join(','))).size>=2);
        for(const [i,d] of out.entries()){
            const m=metrics[i],last=d.steps[d.steps.length-1],s=e.trackGeometry.descriptor(last.type);
            const end=e.coordinates.translated(e.coordinates.translated(last,e.coordinates.rotate({x:s.endX/32,y:s.endY/32},last.dir)),{x:0,y:0});
            const dir=(last.dir+s.endDirection)%4,close=e.coordinates.add(end,dir);
            assert.equal(close.x,0);assert.equal(close.y,0);assert.equal(last.z+s.endZ,0);assert.equal(dir,0);
            assert(d.composedCourse&&d.physics.ok&&m.actualLeft&&m.actualRight&&m.drops>=2,JSON.stringify({type,seed:d.experimentSeed,ph:d.physics,stats:m}));
            assert(e.nativeCapabilities.nativeDesignAllowed(k,d));
            assert.equal(m.liftGroups,1);
            if(type===99)assert(d.physics.drop>=10&&m.bankedTurns>=2);
        }
        assert(out.some(d=>Math.max(...d.foot.map(f=>f.x))-Math.min(...d.foot.map(f=>f.x))>=10));
    }
});
check('composed geometry enters normal scoring and type shortlist; no-money is not required',()=>{
    const {e,kind}=composerFixture(),k=kind(99);
    const opts=e.designOptions.designOptions(k,1000000);
    assert(opts.some(o=>o.design.composedCourse),'composition not considered');
    const chosen=e.designShortlist.designShortlist(k,opts,2,0);
    assert(chosen.some(o=>o.design.composedCourse),'composition lost at shortlist');
    assert(e.designShortlist.ambitiousProbeChoices(chosen.map(o=>({kind:k,...o})),1).some(o=>o.design.composedCourse));
    assert.equal(e.courseComposer.options(k,1).length,0);
});
check('available coaster classes have equal construction priority before quality and site comparison; urgent services still win',()=>{
    const {e,kind}=composerFixture();
    assert.equal(new Set([99,4,95,54,94,15,19].map(t=>e.buildPriority.buildPriority(kind(t),false))).size,1);
    assert(e.buildPriority.buildPriority({type:28,cat:'shop'},true)>e.buildPriority.buildPriority(kind(4),false));
});
check('explicit teacher-endorsed 5.28 pleasure contributes standard context geometry targets without becoming a universal quality exemption',()=>{
    const {p,e,kind}=composerFixture(),k=kind(99);
    const original=e.courseComposer.ambitions(k,0).target;
    const d=e.courseComposer.compose(k,3,0);
    assert(d);
    const db=e.globalMemory.snapshot(),key=e.globalMemory.layoutKey(k.type,d);
    e.globalMemory.record(k.type,d,[528,661,285],{source:'player'});
    const fresh=e.globalMemory.snapshot();assert(fresh.layouts[key].geometry);
    // Deliberately teach a high, verified-scale geometry vector to test the
    // persistence-to-generator junction, not a fictional native run.
    fresh.layouts[key].geometry[0]=320;
    fresh.teachings=[{type:k.type,layout:key,family:e.launchQuality.family(k.type,d),context:'standard',label:'learn',ratings:[528,661,285]}];
    e.globalMemory.commitSnapshot(fresh);
    assert(e.coasterEngineering.profile(99).samples>=1);
    assert(e.courseComposer.ambitions(k,2).target>original);
    p.flags.forbidHighConstruction=true;
    assert(e.courseComposer.ambitions(k,0).restricted);
    assert(e.courseComposer.ambitions(k,0).target<=96);
});
check('background search rotates available types and repair tasks; stopping clears all jobs',()=>{
    const st={profile:2,generation:1,cycles:1,physicsFeedback:{},designGoals:{},running:true,dry:false},steps=[];
    const engines={parkState:{state:st},runtimeJobs:{slicedRuntime:true},roundMonitor:{log:()=>{}},
        proceduralDesign:{createDesignJob:(k)=>{let n=0;return {advance:()=>{steps.push(k.type);return ++n===2;},progress:()=>String(n),result:()=>({signature:'done-'+k.type})};}}};
    const env={engines,context:{getTrackSegment:()=>{}},initializers:[]};vm.createContext(env);
    const source=fs.readFileSync(path.join(__dirname,'../src/construction/designCache.js'),'utf8');
    vm.runInContext(source+';var motor=createDesignCacheMotor(engines,function(n,f){initializers.push([n,f]);});initializers.sort(function(a,b){return a[0]-b[0];}).forEach(function(x){x[1]();});',env);
    const m=env.motor,k=t=>({type:t,advanced:true,name:'type '+t});m.designQuota=3;
    m.freeDesigns(k(99));m.freeDesigns(k(4));m.freeDesigns(k(54));
    assert(m.queueStatus().includes('99')&&m.queueStatus().includes('4')&&m.queueStatus().includes('54'));
    assert.equal(m.designQuota,0);
    for(let i=0;i<6;i++)m.pumpDesign();
    assert.deepEqual(steps,[99,4,54,99,4,54]);
    assert(m.status(k(4)).includes('ready 1'));
    m.designQuota=2;m.freeDesigns(k(99));m.freeDesigns(k(4));m.designJob=null;assert.equal(m.queueStatus(),'');
});

function readyImportFixture(){
    const f=composerFixture({size:96,park:{cash:3000000,bankLoan:0}}),{p,e,st,kind}=f;
    const k=kind(99),d=e.courseComposer.compose(k,3,0);
    assert(d,'native mock source course');
    const record={name:'mock trained reference',format:2,type:99,types:[99],vehicleKey:'unresearched.train',source:'RCT1',mode:1,stationStart:0,station:d.station,ratings:[60,73,46],seq:d.steps.map(t=>[t.type,t.lift?128:0])};
    p.park.research.inventedItems=[{type:'ride',rideType:99,category:'rollercoaster',object:0}];
    const objects=p.ctx.getAllObjects;
    p.ctx.getAllObjects=t=>t==='ride'?[{index:0,identifier:'test.researched',rideType:[99]},{index:2,identifier:'unresearched.train',rideType:[99]}]:objects(t);
    e.inventory.catalogInventory=p.park.research.inventedItems;
    st.trackSource=1;st.legacyTracks=true;st.selfReview=true;
    e.localTracks.localTracks={designs:[record],knowledge:{}};
    e.libraryJobs.clearLibraryJobs();
    return {...f,k,record,d};
}
check('original imported woody and mini from user screenshots exist with correct reference ratings',()=>{
    const {e}=composerFixture(),records=e.localTracks.localTracks.designs;
    const woody=records.find(r=>r.name.includes('0753')&&r.type===99);
    const mini=records.find(r=>r.name.includes('0425')&&r.type===95);
    assert(woody&&mini);equal(woody.ratings,[60,73,46]);equal(mini.ratings,[47,72,57]);
});
check('primary imported layout supports researched replacement vehicle and still needs native test',()=>{
    const {p,e,k,record}=readyImportFixture();
    const d=e.trackLibrary.replayLocal(k,record);
    assert(d,'native reference replay');assert(d.libraryVehicleFallback);assert.equal(d.vehicleObject,null);
    assert(e.coasterStrategy.referenceEligible(k,d));
    assert(!e.trackLibrary.replayLocal({...k,type:15},record));
    p.park.research.inventedItems.push({type:'ride',rideType:99,category:'rollercoaster',object:2});
    const exact=e.trackLibrary.replayLocal(k,record);assert(exact);assert.equal(exact.vehicleObject,2);
});
check('independent import scoring retains eligible reference and reports actual decoded counts without composer',()=>{
    const {e,k,st}=readyImportFixture();
    st.trackSource=0;
    e.trackLibrary.libraryDesigns(k);for(let n=0;n<10;n++)e.libraryJobs.pumpLibrary();
    const choices=e.designOptions.designOptions(k,3000000,'prebuilt');
    assert(choices.length&&choices.every(o=>o.design.library),st.trace.join(' / '));
    assert(e.trackLibrary.indexReport(k).includes('1/1 originals'));
    assert(choices.some(o=>o.design.libraryVehicleFallback));
    const own=e.designOptions.designOptions(k,3000000,'custom');
    assert(own.every(o=>!o.design.library));
    const items=choices.concat(own).map(o=>({kind:k,...o,priority:3}));
    const ready=e.designShortlist.readyCoasterChoices(items,1,false);
    assert(ready.some(it=>it.design.library));assert(ready.some(it=>!it.design.library));
    st.trackSource=1;assert(e.designShortlist.readyCoasterChoices(items,1,true).every(it=>it.design.library));
});
function verifyEarlyWoody(derived){
    const {p,e,st,k}=readyImportFixture();
    if(derived){
        p.park.research.inventedItems=[{type:'ride',rideType:52,category:'rollercoaster',object:0}];
        const prior=p.ctx.getAllObjects;
        p.ctx.getAllObjects=t=>t==='ride'?[{index:0,identifier:'test.researched',rideType:[52,99]},{index:2,identifier:'unresearched.train',rideType:[99]}]:prior(t);
        const initial=e.inventory.researchedRides(true);
        assert(initial.some(r=>r.rideType===99&&r.derivedVariant));
        e.inventory.catalogInventory=initial;
        e.libraryJobs.clearLibraryJobs();
    }
    p.map.getTrackIterator=()=>null;
    p.park.research.stage='finished_all';st.running=true;st.landExpansion=false;st.guestAwareness=false;
    for(let x=10;x<62;x++)p.setTile(x,45,[{type:'footpath',baseZ:16,clearanceZ:32,edges:(x>10?1:0)|(x<61?4:0),isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0}]);
    st.anchorCache['35,45:16']={x:35,y:45,z:16,roomScore:100};
    st.coasterSlots.opened=[{key:'flat1',coaster:false,month:2},{key:'flat2',coaster:false,month:2}];
    e.runtimeJobs.slicedRuntime=true;
    e.trackLibrary.libraryDesigns(k);for(let n=0;n<10;n++)e.libraryJobs.pumpLibrary();
    const snapshot=e.parkAnalysis.analyse();snapshot.openRides=1;snapshot.rides=1;st.snapshot=snapshot;
    let done=false,plan=null;
    const r=e.constructionPlanner.constructionPlan(snapshot,v=>{done=true;plan=v;});
    if(r!==e.workScheduler.PLAN_PENDING){done=true;plan=r;}
    let slices=0;
    for(;slices<3200&&!done&&e.workScheduler.planningContinuation;slices++){
        const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed+=4;q.fn();
        e.libraryJobs.pumpLibrary();
    }
    console.log('WOODY PLANNER SLICES='+slices+' | derived='+derived);
    assert(slices<=90,'ready coaster took '+slices+' scheduler slices');
    assert(done&&plan&&plan.construction&&plan.kind.type===99&&plan.site.design.library,st.buildNote+' | '+st.trace.join(' / '));
    assert(st.trace.some(t=>t.includes('READY COASTER PASS')));
    assert(e.catalogAudit.read().find(r=>r.name.endsWith(' #99')).lines.some(l=>l.includes('footprint/access viable')));
}
check('actual sliced planner can select a prebuilt woody before any steel is researched on roomy owned park',()=>verifyEarlyWoody(false));
check('actual planner can build derived classic woody ID 99 when only shared object research ID 52 is explicit',()=>verifyEarlyWoody(true));
check('native research expansion preserves all exact supported junior and mini types, excludes unresearched objects and internal alt aliases',()=>{
    const {p,e}=composerFixture();
    p.park.research.inventedItems=[{type:'ride',rideType:4,category:'rollercoaster',object:0},{type:'ride',rideType:87,category:'rollercoaster',object:0}];
    const initial=clone(p.park.research.inventedItems),objects=p.ctx.getAllObjects;
    p.ctx.getAllObjects=t=>t==='ride'?[{index:0,identifier:'mock.multi',rideType:[4,87,95,95,58,255]},{index:2,identifier:'mock.locked',rideType:[95,99]}]:objects(t);
    const rows=e.inventory.researchedRides(true);equal(rows.map(r=>r.rideType),[4,87,95]);
    assert(rows.every(r=>r.object===0));assert.equal(rows.find(r=>r.rideType===95).derivedVariant,true);
    assert.equal(rows.find(r=>r.rideType===87).derivedVariant,false);equal(p.park.research.inventedItems,initial);
    equal(e.inventory.rawResearchRides(),initial);
    assert(e.catalogAudit.read()[0].lines.includes('Derived technical variant pairs: 1'));
});
check('every embedded native coaster type is a tracked catalog entry with its own native capability profile',()=>{
    const {e}=composerFixture();
    const rides=e.nativeDescriptors.NATIVE_CAPABILITIES.rides,ids=Object.keys(rides).filter(t=>rides[t].c==='rollerCoaster').map(Number);
    assert.equal(ids.length,44);
    for(const id of ids){const k=e.inventory.catalogKind(id),c=e.nativeCapabilities.nativeCapability(id);assert(k&&k.cat==='rollercoaster'&&k.tracked&&k.dynamicNative&&c.type===id,id);}
    const trio=[4,87,95].map(t=>e.nativeCapabilities.nativeCapability(t));
    equal(trio.map(c=>Object.keys(c.groups).length),[20,26,24]);
    equal(trio.map(c=>c.support),[12,16,15]);
    assert(!trio[0].groups.slopeRollBanking&&trio[1].groups.slopeRollBanking);
    assert(e.nativeCapabilities.nativeCapability(51).vertical&&!e.nativeCapabilities.nativeCapability(15).vertical);
    assert(e.nativeCapabilities.nativeCapability(52).support>e.nativeCapabilities.nativeCapability(99).support);
});
check('type coverage distinguishes recognised but locked, exact and mapped imports, actual ranking, and site rejection counts without native actions',()=>{
    const {p,e,k,st}=readyImportFixture();
    e.inventory.invalidateInventory();e.inventory.researchedRides(true);
    const before=p.actions.length;e.catalogAudit.rank(k,'prebuilt','eligible',2,1);e.catalogAudit.probe(k,'prebuilt',{'queue path geometry':2},false);
    const report=e.catalogAudit.read(),row=report.find(r=>r.name.endsWith(' #99')),locked=report.find(r=>r.name.endsWith(' #95'));
    assert(row.lines.some(l=>l.includes('Research: AVAILABLE')));assert(row.lines.some(l=>l.includes('queue path geometry: 2')));
    assert(row.lines.some(l=>l.includes('2 candidates, 1 retained')));assert(locked.lines.includes('Research: not yet available'));
    assert.equal(p.actions.length,before);
    const data=e.knowledgeReport.read();assert(e.knowledgeReport.entries(data,8).length>=45);
    equal(e.knowledgeReport.detail(data,8,data.catalogAudit[0]),[data.catalogAudit[0].name,...data.catalogAudit[0].lines]);
});


check('old type cooldown records do not block rejected coaster classes, and a real recent rejection keeps alternatives eligible',()=>{
    const {p,e,st,kind}=composerFixture(),k=kind(95),d=e.courseComposer.compose(k,0,0);
    assert(d);st.qualityHistory[k.type]={count:3,lastMonth:p.dt.monthsElapsed,untilMonth:p.dt.monthsElapsed+3};
    assert(!e.qualityMemory.qualityHeld(k));
    e.qualityMemory.recordQualityRejection({type:k.type,cat:k.cat,design:d},'poor test');
    assert(!e.qualityMemory.qualityHeld(k));assert.equal(st.qualityHistory[k.type].untilMonth,p.dt.monthsElapsed);
    assert(e.rideDemand.catalogBuildable(k,1e7));
    assert(e.learningDecisionAudit.lines(k.type).length===0);
});
check('rejected exact course is avoided but same-type related geometry, other types and new chain settings are not blacklisted',()=>{
    const {e,st,kind}=composerFixture(),k=kind(95),out=e.courseComposer.options(k,1e7),d=out[0];
    e.layoutOriginality.rejectLayout(k.type,d);
    const exact=e.layoutOriginality.compareLayouts(k.type,d,e.layoutOriginality.layoutMetrics(d));assert(exact.exact);
    const c=e.layoutOriginality.layoutMetrics(d).course;
    assert(e.failedFamilies.failedFamilyMatch(k.type,d,{course:c}));
    assert(!e.failedFamilies.failedFamilyMatch(99,d,{course:c}));
    const changed={...d,metrics:null,steps:d.steps.map((t,i)=>i===1?{...t,lift:!t.lift}:t)};
    const near=e.layoutOriginality.compareLayouts(k.type,changed,e.layoutOriginality.layoutMetrics(changed));
    assert(!near.exact&&!near.globalRejected&&near.failedFamily);
    assert(e.designOptions.designOptions(k,1e7,'custom').some(o=>o.design.signature!==d.signature));
    assert(e.learningDecisionAudit.lines(k.type).some(s=>s.includes('penalty | same-type failed family')));
    assert(e.learningDecisionAudit.lines(k.type).some(s=>s.includes('reject | exact rejected/used geometry')));
});
check('a severe previous design goal guides but cannot eliminate every fresh coaster candidate',()=>{
    const {e,st,kind}=composerFixture(),k=kind(95);
    st.designGoals[k.type]={direction:'higher',hill:100,inversions:20,length:10000,severe:true};
    const options=e.designOptions.designOptions(k,1e7,'custom');
    assert(options.length>0);
    assert(options.some(o=>!e.designExperience.goalMatch(o.design,st.designGoals[k.type])));
});
check('Trinity Islands junior E4.25 I6.17 N3.91 is acceptable without an inappropriate Aggro intensity target; high E is not a hard fail',()=>{
    const {e,kind}=composerFixture(),k=kind(95),rv=[425,617,391];
    assert.equal(e.rideQuality.qualityFailure(k,rv),'');assert(!e.rideQuality.tooSoft(k,rv));
    assert.equal(e.rideQuality.qualityFailure(kind(4),rv),'');
    assert.equal(e.rideQuality.qualityFailure(k,[1400,600,300]),'');
    assert(e.rideQuality.qualityFailure(k,[800,1400,300]));assert(e.rideQuality.qualityFailure(k,[800,600,1400]));
    assert(!e.globalMemory.ratingEvidence([1400,600,300],false).hard);
    assert(!e.globalMemory.ratingEvidence(rv,false,false,95).bad);assert(e.globalMemory.ratingEvidence(rv,false,false,99).bad);
    const d=e.courseComposer.options(k,1e7)[0],key=e.globalMemory.layoutKey(k.type,d);
    e.globalMemory.record(k.type,d,[1400,600,300],{source:'player'});
    const db=e.globalMemory.snapshot();Object.assign(db.layouts[key],{bad:1,hard:1,good:0,sum:0});
    const migrated=e.memoryTransfer.normalize(db);assert.equal(migrated.layouts[key].hard,0);assert.equal(migrated.layouts[key].good,1);
    equal(migrated.layouts[key].fingerprints,db.layouts[key].fingerprints);
    const junior=e.courseComposer.options(k,1e7)[1],jk=e.globalMemory.layoutKey(k.type,junior);
    e.globalMemory.record(k.type,junior,rv,{source:'player'});
    const legacy=e.globalMemory.snapshot();Object.assign(legacy.layouts[jk],{bad:1,good:0});
    const corrected=e.memoryTransfer.normalize(legacy);assert.equal(corrected.layouts[jk].good,1);assert.equal(corrected.layouts[jk].bad,0);
    assert(e.globalMemory.assess(k.type,junior).proven);

});
if(process.env.PARK_AI_TRAINING_JSON)check('actual Forest/Trinity shared learning data retains results and offers baseline and learned coaster branches with Global ON',()=>{
    const raw=JSON.parse(fs.readFileSync(process.env.PARK_AI_TRAINING_JSON,'utf8')).autonomousParkAI,sharedData={};
    for(const [section,value] of Object.entries(raw))if(value&&value.v1)sharedData['autonomousParkAI.'+section+'.v1']=value.v1;
    const {e,st,kind}=composerFixture({sharedData});st.globalLearning=true;
    const db=e.globalMemory.snapshot();assert.equal(db.observations,raw.globalLearning.v1.observations);
    assert.equal(Object.keys(db.layouts).length,Object.keys(raw.globalLearning.v1.layouts).length);
    for(const type of [95,99]){
        const k=kind(type),prof=e.coasterEngineering.profile(type),base=e.courseComposer.ambitions(k,0),amb=e.courseComposer.ambitions(k,2);
        st.globalLearning=false;assert.equal(e.courseComposer.ambitions(k,0).target,base.target);
        st.globalLearning=true;assert(amb.target>=base.target);
        const options=e.designOptions.designOptions(k,1e7,'custom');
        const gates=options.map(o=>e.coasterEngineering.siteGate(k,o.design,null,96,1e7,100000,{sampled:25,room:20,relief:0}));
        assert(options.length>0,type+' lost all scored alternatives');
        assert(gates.some(g=>g.ok),type+' lost all engineering site candidates');
        const compact=options.filter(o=>o.design.composedCourse).sort((a,b)=>a.design.steps.length-b.design.steps.length)[0];
        assert(compact,type+' missing composed alternative');
        console.log('Actual shared data Global ON: type '+type+' | '+options.length+' scored alternatives | '+gates.filter(g=>g.ok).length+' engineering eligible | baseline '+(base.target*.09375).toFixed(1)+'m | learned '+(amb.target*.09375).toFixed(1)+'m | shortest composed '+compact.design.steps.length+' pieces');
    }
});

// v0.26.4 – independent growth and measured course evolution
check('single and repeated poor native ratings remain ranking penalties; confirmed exact physics evidence still rejects',()=>{
    const p=sandbox(testBuild);p.plugin.main();const e=p.env.__testEngines;
    const d=layout([1,4,5,6,9,10,15,0]),other=layout([1,4,5,6,9,10,15,16]);
    assert(e.globalMemory.record(15,d,[100,71,25],{source:'ai'}));
    const a=e.globalMemory.assess(15,d);assert(!a.reject&&a.score<0&&a.samples===1);
    assert(!e.globalMemory.assess(52,d).reject);assert(!e.globalMemory.assess(15,other).reject);
    assert(!e.globalMemory.record(15,d,[100,71,25],{source:'ai'}));
    assert(!e.globalMemory.assess(15,d).reject);
    assert(e.globalMemory.record(15,d,[115,81,35],{source:'ai'}));assert(!e.globalMemory.assess(15,d).reject);
    assert(e.globalMemory.record(15,other,null,{physics:true,source:'ai'}));assert(e.globalMemory.assess(15,other).reject);
    p.api.state.globalLearning=false;assert(!e.globalMemory.assess(15,d).reject);
});
check('empty placement rounds persist independent growth debt and alternate recovery even at saturated coaster searches',()=>{
    const p=sandbox(testBuild);p.plugin.main();const e=p.env.__testEngines,st=e.parkState.state;
    st.storageLoaded=true;st.profile=2;st.coasterSearchRounds=1000;
    for(let i=0;i<3;i++)e.growthPolicy.notePlacementRound(null,[]);
    assert(st.growthRecoveryPending&&st.rideDryRounds>=3);
    assert(Object.values(p.parkStorage).some(x=>x.growthRecoveryPending===true));
    st.placementPass=2;assert(e.growthPolicy.recoveryNeedsFlat({month:3},false,false));
    st.placementPass=3;assert(!e.growthPolicy.recoveryNeedsFlat({month:3},false,false));
    e.growthPolicy.noteBuiltPlacement({flat:true,cat:'thrill'},true);
    assert(!st.growthRecoveryPending&&st.rideDryRounds===0);
});
check('actual sliced planner prioritizes a researched ordinary attraction after prolonged coaster drought',()=>{
    const {p,e,st,k}=readyImportFixture();
    const prev=p.ctx.getAllObjects;
    p.ctx.getAllObjects=t=>t==='ride'?[...prev(t),{index:3,identifier:'test.twist',legacyIdentifier:'twist',rideType:[21]}]:prev(t);
    p.park.research.inventedItems.push({type:'ride',rideType:21,category:'thrill',object:3});
    e.inventory.catalogInventory=p.park.research.inventedItems;
    p.park.research.stage='finished_all';st.running=true;st.landExpansion=false;st.guestAwareness=false;
    for(let x=10;x<62;x++)p.setTile(x,45,[{type:'footpath',baseZ:16,clearanceZ:32,edges:(x>10?1:0)|(x<61?4:0),isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0}]);
    st.anchorCache['35,45:16']={x:35,y:45,z:16,roomScore:100};
    st.coasterSlots.opened=[{key:'flat1',coaster:false,month:2},{key:'flat2',coaster:false,month:2}];
    st.recoveryStartsFirst=false;st.placementPass=1;st.coasterSearchRounds=1000;st.growthRecoveryPending=true;st.rideDryRounds=8;
    e.runtimeJobs.slicedRuntime=true;
    const snapshot=e.parkAnalysis.analyse();snapshot.openRides=1;snapshot.rides=1;st.snapshot=snapshot;
    let done=false,plan=null;
    const r=e.constructionPlanner.constructionPlan(snapshot,v=>{done=true;plan=v;});
    if(r!==e.workScheduler.PLAN_PENDING){done=true;plan=r;}
    for(let n=0;n<600&&!done&&e.workScheduler.planningContinuation;n++){
        const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed+=4;q.fn();
        e.libraryJobs.pumpLibrary();
    }
    assert(done&&plan&&plan.construction&&plan.kind.type===21,st.buildNote+' | '+st.trace.slice(0,30).join(' / '));
    assert(plan.recoveryPriority,st.trace.slice(0,40).join(' / '));
    assert(st.trace.some(t=>t.includes('Independent growth recovery')));
});
check('touch/editor pause clears only after verified unchanged geometry and automatically resumes unopened coaster test',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;
    a.reviewed=true;a.lifecycleTests=3;a.customers=0;
    let editing=true;p.env.ui.getWindow=name=>editing&&name==='rideconstruction'?{}:null;
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(!plan&&a.editorPaused&&a.lifecycleTests===3);
    editing=false;plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.args.status===2&&!a.editorPaused&&!a.reviewed&&a.lifecycleTests===0);
    e.maintenanceExecutor.runMaintenance(plan);assert.equal(r.status,'testing');assert.equal(a.lifecycleTests,1);
    // An opened ride must not be automatically reopened after manual closure.
    r.status='closed';a.reviewed=true;a.mixCounted=true;
    assert(!e.rideLifecycle.testEligible(a,r));
});
check('native test query rejected by temporary construction editor does not consume failure budget',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;
    const query=p.ctx.queryAction;
    p.ctx.queryAction=(act,args,cb)=>act==='ridesetstatus'?cb({error:1,errorMessage:'Ride is being built in construction window'}):query(act,args,cb);
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===2);
    e.maintenanceExecutor.runMaintenance(plan);assert.equal(a.lifecycleTests,0);assert(a.editorPaused);
    p.ctx.queryAction=query;p.dt.ticksElapsed+=180;
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);assert(plan&&plan.args.status===2);
    e.maintenanceExecutor.runMaintenance(plan);assert.equal(r.status,'testing');
});
check('pass-through straight rear downhill and front spike are recognized without rejecting real loop courses',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines;
    const d={...layout([1,1,0,6,7,5,5,11,14,15,0]),openTrack:true,operatingMode:3,frontCount:7};
    assert(e.launchQuality.plainSpike(d));
    const improved={...d,steps:d.steps.slice()};improved.steps[4]={...improved.steps[4],type:40};
    assert(!e.launchQuality.plainSpike(improved));
});


check('foreground proposal time budget rotates without native action or design failure and preserves growth debt',()=>{
    const p=sandbox(testBuild);p.plugin.main();p.api.restorePark();const e=p.env.__testEngines,st=e.parkState.state;
    st.running=true;st.profile=2;st.rideDryRounds=2;
    e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    let resumed=false;e.workScheduler.schedulePlanning(()=>{resumed=true;});
    p.dt.ticksElapsed+=4100;
    e.centralEngine.tick();
    assert(!resumed&&!st.busy&&!e.workScheduler.planningContinuation);
    assert(st.growthRecoveryPending&&e.roundMonitor.latestRound().outcome==='Planning rotated');
    assert(!p.actions.some(x=>x[0]==='execute'));
});


check('pass-through steel launch redesign preserves same station, mode, verified rear connection and native retest',()=>{
    const {p,e,r,a}=qualityFixture({type:15,launch:true,passThrough:true});
    r.status='closed';r.excitement=100;r.intensity=71;r.nausea=25;a.failedRatings=[100,71,25];a.retire=true;e.runtimeJobs.slicedRuntime=true;
    const c=e.qualityRenovation.candidate(a,r);
    assert(c&&c.role==='redesign'&&c.design.operatingMode===3&&c.design.frontCount<c.design.steps.length&&c.design.inversions>=1,'no compatible pass-through course');
    e.qualityRenovation.run({asset:a});
    for(let i=0;i<800&&e.workScheduler.buildContinuation;i++){const f=e.workScheduler.buildContinuation;e.workScheduler.buildContinuation=null;f();}
    assert(a.repairAwait&&!a.repairProtected&&a.design.inversions>=1&&e.assetOwnership.stillOwned(a,r),p.api.state.decision);
    assert.equal(r.mode,3);
    assert(!p.actions.some(x=>x[1]==='ridedemolish'||x[1]==='trackremove'&&x[2].x===r.stations[0].start.x&&x[2].y===r.stations[0].start.y));
});
check('confirmed failed unchanged coaster without compatible repair retires only after separated exhausted reviews',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';r.excitement=111;r.intensity=572;r.nausea=83;a.retire=true;a.failedRatings=[111,572,83];r.mode=34;
    for(let i=1;i<=2;i++){
        assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
        assert(a.qualityHold&&a.qualityHold.exhaustedChecks===i&&!a.qualityHold.retireAllowed);
        assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
        assert.equal(a.qualityHold.exhaustedChecks,i);
        p.dt.ticksElapsed+=1025;
    }
    const plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.action==='ridedemolish'&&a.qualityHold.retireAllowed);
    assert(p.map.getRide(r.id)&&!p.actions.some(t=>t[1]==='ridedemolish'));
    // Occupancy changed after plan: executor must refuse stale demolition.
    r.isEmpty=false;r.guestCount=1;e.maintenanceExecutor.runMaintenance(plan);
    assert(p.map.getRide(r.id)&&!p.actions.some(t=>t[0]==='execute'&&t[1]==='ridedemolish'));
});


// v0.27.0: measured quality evolution, Quark regression and bounded lifecycle.
check('Quark ratings E2.30 I6.03 N1.70 trigger automatic renovation even with demolition disabled',()=>{
    const {p,e,r,a,st}=qualityFixture();r.excitement=230;r.intensity=603;r.nausea=170;st.autoDemolish=false;
    let plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.args.status===0);e.maintenanceExecutor.runMaintenance(plan);assert.equal(r.status,'closed');
    const c=e.qualityRenovation.candidate(a,r);assert(c);
    // A genuinely affordable changed section must use the same reserve in planner and executor.
    p.park.cash=e.reserves.cashReserve()+e.qualityRenovation.reserveFor(a,c)+1;
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.action==='qualityrenovation',st.trace.join('; '));e.maintenanceExecutor.runMaintenance(plan);
    assert(a.repairAwait&&e.assetOwnership.stillOwned(a,r)&&!a.repairProtected,st.decision);
    plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.args.status===2);e.maintenanceExecutor.runMaintenance(plan);assert.equal(r.status,'testing');
});
check('confirmed weak coaster with insufficient funds does not loop on unaffordable renovation; bounded replacement',()=>{
    const {p,e,r,a,st}=qualityFixture();r.status='closed';r.excitement=230;r.intensity=603;r.nausea=170;
    p.park.cash=e.reserves.cashReserve();assert(e.qualityRenovation.candidate(a,r));
    for(let i=1;i<=2;i++){
        assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));assert(a.qualityHold&&a.qualityHold.exhaustedChecks===i&&a.qualityHold.reason.includes('funding'));
        assert.equal(a.qualityAttempts||0,0);p.dt.ticksElapsed+=1025;
    }
    const plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.action==='ridedemolish'&&a.qualityHold.retireAllowed);assert(st.growthRecoveryPending);
    e.maintenanceExecutor.runMaintenance(plan);assert(!p.map.getRide(r.id));
});
check('foreground site search yields to a measured weak owned coaster instead of waiting 4096 ticks',()=>{
    const {p,e,r,a,st}=qualityFixture();r.excitement=230;r.intensity=603;r.nausea=170;
    e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    let resumed=false;e.workScheduler.schedulePlanning(()=>{resumed=true;});
    p.dt.ticksElapsed+=64;e.centralEngine.tick();
    assert(!resumed&&!e.workScheduler.planningContinuation&&r.status==='closed'&&a.retire);
});
check('a novel legal perimeter course is not vetoed by the shape heuristic; experimental site can win',()=>{
    const {p,e,r,a,st}=qualityFixture(),k=e.inventory.catalogKind(a.type),d=a.design;
    assert(!e.courseQuality.coasterCourseQuality(k,d).ok);
    assert(e.courseQuality.enforceCourse(k,d));
    st.placementPass=1;
    assert(e.buildPriority.preferCourseSite({kind:k,priority:4,score:1,courseScore:0,experiment:true},{kind:k,priority:4,score:900,courseScore:100,experiment:false}));
    assert(!e.buildPriority.preferCourseSite({kind:k,priority:4,score:1,experiment:true},{kind:k,priority:5,score:900,experiment:false}));
});
check('composer experiments vary principal lift/drop and include same-heading immediate descent',()=>{
    const {e,kind}=composerFixture(),k=kind(99),out=[];
    for(let i=0;i<24;i++){const d=e.courseComposer.compose(k,i,0);if(d)out.push(d);}
    assert(out.length>=5&&new Set(out.map(d=>d.hill)).size>=2);
    assert(out.some(d=>d.steps.some((t,i)=>t.type===9&&d.steps[i+1]&&d.steps[i+1].type===12)), 'no immediate drop after crest');
});

check('native retest rejected three times is no longer an indefinite repairAwait hold and does not invent a new measured failure',()=>{
    const {p,e,r,a,st}=qualityFixture();r.status='closed';r.flags=0;r.excitement=r.intensity=r.nausea=0;
    a.qualityAttempts=3;a.repairAwait={before:[230,603,170],started:100,kind:'quality',testAttempts:3,solution:'attempt'};
    const old=e.globalMemory.snapshot();
    assert(!e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true));
    assert(!a.repairAwait&&a.retestUnavailable&&a.retire);equal(e.globalMemory.snapshot(),old);
    const plan=e.maintenancePlanner.maintenancePlan(e.parkAnalysis.analyse(),false,true);
    assert(plan&&plan.action==='ridedemolish',st.trace.join('; '));
});
check('persistent legacy quality hold is re-evaluated on reload, existing interrupted journals remain protected',()=>{
    const {p,e,r,a,st}=qualityFixture();r.status='closed';r.excitement=230;r.intensity=603;r.nausea=170;
    a.qualityHold={reason:'old v0.26.4 reserve',retryAt:99999,revision:0,exhaustedChecks:2};
    e.parkStorage.persistPark();st.storageLoaded=false;st.ownedRides={};e.parkStorage.restorePark();
    const saved=st.ownedRides[r.id];assert(saved&&!saved.qualityHold&&e.assetOwnership.stillOwned(saved,r));
    saved.repairJournal={kind:'quality'};saved.qualityHold={reason:'interrupted',retryAt:99999};e.parkStorage.persistPark();
    st.storageLoaded=false;st.ownedRides={};e.parkStorage.restorePark();
    assert(st.ownedRides[r.id].repairProtected&&st.ownedRides[r.id].repairJournal);
});

// v0.28.1: attraction-first network; actual site before route and no naked expansion.
function networkFixture(mode,far=60){
    const p=sandbox(testBuild,{size:far+12,flags:{forbidHighConstruction:mode==='tunnel'},park:{cash:1000000}}),e=p.env.__testEngines,st=e.parkState.state;
    st.running=true;st.profile=2;st.terrainWork=true;st.globalLearning=false;st.noSiteRounds=1;
    const h=mode==='tunnel'?96:16, gate=(seq)=>({type:'entrance',baseZ:h,clearanceZ:h+48,direction:2,sequence:seq,object:0,footpathSurfaceObject:0,footpathObject:65535,isGhost:false});
    const path=(edges)=>({type:'footpath',baseZ:h,clearanceZ:h+32,edges,isGhost:false,isQueue:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0});
    const gone={},built=new Map(),groundEdits=new Map(),rootEdges={};p.map.getTile=(x,y)=>{
        const gateTile=x===2&&y>=5&&y<=7, connected=y===6&&x>=3&&x<=9,strip=y===6&&x>=10&&x<far,district=x>=far&&x<far+9&&y>=2&&y<=10;
        const owned=gateTile||connected||strip||district,wet=mode==='bridge'&&strip&&x>=16&&x<=21;
        const g={type:'surface',baseZ:h,clearanceZ:h,slope:0,waterHeight:wet?64:0,parkFences:0,hasOwnership:owned,hasConstructionRights:owned};
        let es=[g];
        if(gateTile)es.push(gate(y===6?0:y===7?1:2));
        if(connected&&!gone[x])es.push(path(rootEdges[x]===undefined?(x===9?1:5):rootEdges[x]));
        if(mode==='tunnel'&&strip&&x>=16&&x<=21)es.push({type:'track',baseZ:h,clearanceZ:h+240,isGhost:false});
        // Existing disconnected pavement at the destination is not a valid new route root.
        if(district&&x===far+7&&y===9)es.push(path(1));
        const id=x+','+y;if(groundEdits.has(id))Object.assign(g,groundEdits.get(id));if(built.has(id))es.push(built.get(id));
        return {elements:es};
    };
    for(let y=1;y<p.map.size.y-1;y++)for(let x=1;x<p.map.size.x-1;x++)e.spaceAtlas.atlasObserve({x,y},p.map.getTile(x,y).elements);
    p.park.research.inventedItems=[{type:'ride',rideType:21,category:'gentle',object:0}];
    const snap=e.parkAnalysis.analyse(),item={kind:e.inventory.catalogKind(21),object:0,priority:5,score:100};
    const profile=e.config.accessProfile(2,200,5,p.map.size);
    function request(){e.networkExpansion.request([item],profile,200000,snap);}
    function ready(budget=200000,max=5000){for(let i=0;i<max;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(budget);if(e.networkExpansion.status().includes('Ready:'))return true;}return false;}
    return {p,e,st,h,snap,ready,gone,far,built,groundEdits,rootEdges,profile,item,request};
}
check('reserved attraction gets a bridge to a distant district beyond old 48 tile search',()=>{
    const {p,e,snap,ready,far,request}=networkFixture('bridge');
    request();assert(ready(),e.networkExpansion.status());
    const plan=e.networkExpansion.readyPlan(snap,200000,true);
    assert(plan&&plan.networkExpansion&&plan.project&&plan.rideReserve>0);
    assert(plan.route.length>48,plan.label);
    assert(plan.route[0].prev.x<=9);
    assert(plan.route.some(t=>t.p.x>=16&&t.p.x<=21&&t.z>=64));
    assert(plan.route.at(-1).p.x>=far);
    assert(plan.route.at(-1).sd===null&&plan.project.site.anchor.x>=far);
    const reserved=plan.project.site.footprint.concat(plan.project.site.paths.map(t=>t.p),[plan.project.site.en,plan.project.site.ex]).filter(Boolean);
    assert(plan.route.every(t=>!reserved.some(p=>p.x===t.p.x&&p.y===t.p.y)));
    assert.equal(p.actions.length,0);
});
check('independent network tunnels beneath an occupied track barrier and rechecks native connection and budget',()=>{
    const {p,e,snap,ready,h,far,request}=networkFixture('tunnel',36);
    request();assert(ready(),e.networkExpansion.status());
    assert.equal(e.networkExpansion.readyPlan(snap,100,true),null);
    const plan=e.networkExpansion.readyPlan(snap,200000,true);
    assert(plan&&plan.route.at(-1).p.x>=far,plan&&plan.label);
    assert(plan.route.some(t=>t.p.x>=16&&t.p.x<=21&&t.z+(t.sd===null?32:48)<=h));
    assert(plan.route.some(t=>t.terrain));
    assert.equal(p.actions.length,0);
});
check('network never dispatches from a disconnected gate chain; master build and dry mode respected',()=>{
    const {p,e,snap,st,ready,gone,request}=networkFixture('bridge',36);
    request();assert(ready(),e.networkExpansion.status());
    st.dry=true;assert.equal(e.networkExpansion.readyPlan(snap,200000,true),null);st.dry=false;
    st.building=false;assert.equal(e.networkExpansion.readyPlan(snap,200000,true),null);st.building=true;
    gone[5]=true;assert.equal(e.networkExpansion.readyPlan(snap,200000,true),null);
    assert.equal(p.actions.length,0);
});

check('network route really dispatches through the existing native-query path executor with connected bridge and tunnel pieces',()=>{
    for(const mode of ['bridge','tunnel']){
        const {p,e,st,snap,ready,built,groundEdits,rootEdges,request}=networkFixture(mode,36);
        request();assert(ready(),e.networkExpansion.status());
        const plan=e.networkExpansion.readyPlan(snap,200000,true);assert(plan);
        const actions=[];
        p.ctx.queryAction=(act,args,cb)=>{
            actions.push('q:'+act);
            const id=args.x/32+','+args.y/32,t=plan.route.find(t=>t.p.x===args.x/32&&t.p.y===args.y/32&&t.z===args.z);
            if(act==='footpathplace'&&t&&t.terrain&&!groundEdits.has(id)){cb({error:1,errorMessage:'Raise or lower the land first'});return;}
            cb({error:0,cost:100});
        };
        p.ctx.executeAction=(act,args,cb)=>{
            actions.push('e:'+act);
            const id=args.x/32+','+args.y/32;
            if(act==='landsetheight'){groundEdits.set(id,{baseZ:args.height*8,clearanceZ:args.height*8,slope:args.style});cb({error:0,cost:100});return;}
            assert.equal(act,'footpathplace');
            const t=plan.route.find(t=>t.p.x===args.x/32&&t.p.y===args.y/32&&t.z===args.z);assert(t);
            const pid=t.prev.x+','+t.prev.y,prev=built.get(pid);
            if(prev)prev.edges|=1<<t.d;
            else rootEdges[t.prev.x]=(t.prev.x===9?1:5)|(1<<t.d);
            built.set(id,{type:'footpath',baseZ:t.z,clearanceZ:t.z+(t.sd===null?32:48),edges:1<<e.coordinates.rev(t.d),isGhost:false,isQueue:false,isSloped:t.sd!==null,slopeDirection:t.sd,object:args.object,surfaceObject:args.object,railingsObject:args.railingsObject});
            cb({error:0,cost:100});
        };
        e.runtimeJobs.slicedRuntime=false;
        e.expansionExecutor.runExpansion(plan);
        assert(st.expansionProject&&st.expansionProject.item.kind.type===21,mode+': '+st.decision);
        assert.equal(built.size,plan.route.length);
        assert(plan.route.every(t=>e.expansionGeometry.expansionLink(t)));
        const follow=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());
        assert(follow&&follow.construction&&follow.expansionProject===st.expansionProject,st.trace.slice(0,5).join(' | '));
        assert.equal(follow.kind.type,plan.project.item.kind.type);
        equal(follow.site.origin,plan.project.site.origin);
        assert(actions.every((a,i)=>!a.startsWith('e:')||actions[i-1]==='q:'+a.slice(2)));
        if(mode==='tunnel')assert(groundEdits.size>0);
    }
});

check('reservation protects every rotated part of a composed coaster, even elevated track away from the station',()=>{
    const {e,kind}=composerFixture(),k=kind(99),design=e.courseComposer.options(k,10000000)[0];
    assert(design.steps.length>12);
    const origin={x:45,y:45},anchor={x:20,y:20},dir=1,queue={x:21,y:20},exit={x:21,y:19};
    const site={origin,dir,anchor,footprint:[origin],paths:[{p:queue}],portals:[{en:exit,ex:{x:22,y:19}}]};
    const reserved=e.networkExpansion.protect({site,item:{kind:k,design}});
    let elevated=0,remote=0;
    for(const t of design.steps)for(const f of t.parts){
        const p=e.coordinates.translated(origin,e.coordinates.rotate(f,dir));
        assert(reserved[e.coordinates.key(p)],JSON.stringify(p));
        if(f.z>16)elevated++;
        if(e.coordinates.dist(p,origin)>5)remote++;
    }
    assert(elevated>0&&remote>0);assert(reserved[e.coordinates.key(queue)]);assert(reserved[e.coordinates.key(exit)]);
    assert(!reserved[e.coordinates.key(anchor)]);
});
check('empty catalog never schedules or dispatches standalone roads even with abundant money',()=>{
    const {p,e,st,ready,snap,profile}=networkFixture('bridge',36);
    p.park.research.inventedItems=[];e.networkExpansion.request([],profile,200000,snap);
    assert(!ready(200000,1000));assert.equal(e.networkExpansion.readyPlan(snap,200000,false),null);
    assert.equal(p.actions.length,0);
});
check('prepared remote ride does not interrupt an active local proposal or create a second road before ride',()=>{
    const {p,e,st,ready,request,snap}=networkFixture('bridge',36);
    request();assert(ready(),e.networkExpansion.status());
    const round=e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    let resumed=false;e.workScheduler.schedulePlanning(()=>{resumed=true;});
    p.dt.ticksElapsed=Math.ceil((p.dt.ticksElapsed+520)/64)*64;
    e.centralEngine.tick();
    assert(resumed);assert.notEqual(round.choice,'Interrupted for connected public access');
    const plan=e.networkExpansion.readyPlan(snap,200000,true);assert(plan&&plan.project);
    st.expansionProject={network:true,item:plan.project.item};assert.equal(e.networkExpansion.readyPlan(snap,200000,true),null);
    assert.equal(p.actions.filter(a=>a[0]==='execute'&&a[1]==='footpathplace').length,0);
});
// v0.29.0: ratings-informed generation and latency regression coverage.
check('Marcel guidance drives minimum-drop targets and meaningfully ranks predicted deficits, without inventing unknown metrics',()=>{
    const {p,e,kind}=composerFixture(),k=kind(99),r=e.rideRequirements;
    const target=r.targets(99);assert.equal(target.drop,9);assert.equal(target.length,370);assert.equal(target.drops,2);
    const old=p.ctx.getTrackSegment;p.ctx.getTrackSegment=t=>({...old(t),length:100*(old(t).elements.length||1)});
    const d=e.courseComposer.compose(k,3,0);assert(d&&d.physics.ok);
    assert(r.approxLength(d)>0);assert(r.approxLength(d)>d.steps.length*4);
    const rows=r.assess(k.type,d,null);
    assert(rows.some(v=>v.metric==='ride_length'&&v.state==='estimated'));
    assert(rows.some(v=>v.metric==='highest_drop_height'&&v.met));
    assert(rows.some(v=>v.metric==='max_speed'&&v.state==='estimated'));
    assert(rows.some(v=>v.metric==='max_negative_g'&&v.actual===null&&v.met===null));
    const short={steps:d.steps.slice(0,6),openTrack:false},long={steps:d.steps.concat(d.steps),openTrack:false};
    assert(r.approxLength(long)>r.approxLength(short));
    assert(r.score(k,long)>r.score(k,short));
});
check('XYZ volume allows removable real trees, but forbidden clearing and occupied layers are not bypassed',()=>{
    const {p,e,st}=composerFixture();st.terrainWork=true;
    const old=p.ctx.getAllObjects;p.ctx.getAllObjects=t=>t==='small_scenery'?[{index:5,flags:0x10000000,removalPrice:200}]:old(t);
    const tree={type:'small_scenery',object:5,baseZ:16,clearanceZ:64,isGhost:false};
    const track={type:'track',baseZ:88,clearanceZ:144,isGhost:false};
    p.setTile(20,20,[tree,track]);const at={x:20,y:20},c=e.spatialAwareness.live(at);
    assert(e.buildVolume.growthDistrictSpace(at,16,false));assert(e.constructionSpace.volume(c,16,32,true,false,false));
    assert(!e.constructionSpace.volume(c,80,32,true,false,false));assert(e.constructionSpace.volume(c,144,32,true,false,false));
    p.flags.forbidTreeRemoval=true;
    assert(!e.buildVolume.growthDistrictSpace(at,16,false));assert(!e.constructionSpace.volume(c,16,32,true,false,false));
    assert(e.constructionSpace.volume(c,144,32,true,false,false));
});
check('actual sliced planner selects a self-designed wooden coaster on a roomy forested park without steel research',()=>{
    const {p,e,st,k}=readyImportFixture();st.trackSource=3;st.running=true;st.terrainWork=true;st.landExpansion=false;st.guestAwareness=false;
    p.map.getTrackIterator=()=>null;p.park.research.stage='finished_all';
    const oldObjects=p.ctx.getAllObjects;p.ctx.getAllObjects=t=>t==='small_scenery'?[{index:5,flags:0x10000000,removalPrice:100}]:oldObjects(t);
    for(let x=10;x<62;x++)p.setTile(x,45,[{type:'footpath',baseZ:16,clearanceZ:32,edges:(x>10?1:0)|(x<61?4:0),isQueue:false,isGhost:false,isSloped:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0}]);
    const oldTile=p.map.getTile;p.map.getTile=(x,y)=>{const a=oldTile(x,y);if(x>4&&y>4&&a.elements.length===1&&(x+y)%3!==0)return {elements:a.elements.concat([{type:'small_scenery',object:5,baseZ:16,clearanceZ:56,isGhost:false}])};return a;};
    st.anchorCache['35,45:16']={x:35,y:45,z:16,roomScore:100};
    st.coasterSlots.opened=[{key:'flat1',coaster:false,month:2},{key:'flat2',coaster:false,month:2}];
    const snap=e.parkAnalysis.analyse();snap.openRides=1;snap.rides=1;st.snapshot=snap;
    let done=false,plan=null,n=0;const r=e.constructionPlanner.constructionPlan(snap,v=>{done=true;plan=v;});
    if(r!==e.workScheduler.PLAN_PENDING){done=true;plan=r;}
    for(;n<600&&!done&&e.workScheduler.planningContinuation;n++){
        const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed+=4;q.fn();
        e.libraryJobs.pumpLibrary();
    }
    assert(done&&plan&&plan.construction&&plan.kind.type===99&&!plan.site.design.library,st.buildNote+' | '+st.trace.join(' / '));
    assert(n<250,'forested custom coaster took '+n+' slices');console.log('FOREST CUSTOM COASTER SLICES='+n);
    assert.equal(p.actions.length,0,'planning must not remove trees or spend before native execution');
});
check('short foreground watchdog releases an unfinished proposal without cancelling an active construction',()=>{
    const {p,e,st}=composerFixture();st.running=true;st.profile=2;
    e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    let resumed=false;e.workScheduler.schedulePlanning(()=>{resumed=true;});
    p.dt.ticksElapsed+=1200;e.centralEngine.tick();
    assert(!resumed&&!e.workScheduler.planningContinuation&&!st.busy);
    assert(st.buildNote.includes('Planning budget reached'));
});
check('cooperative ranking retains fully scored candidates before completing a slow catalog entry',()=>{
    const {p,e,kind}=composerFixture(),k=kind(99),w=e.workScheduler.startWork();
    vm.runInContext('var wall=100000; Date.now=function(){return wall++;};',p.env);
    let useful=false,done=false;
    for(let i=0;i<180&&!done;i++){
        const result=e.workScheduler.resumeWork(w,'slow candidate ranking',()=>e.designOptions.designOptions(k,10000000,'custom'));
        const partial=w.rankProgress&&w.rankProgress['99:custom'];
        if(!result.done&&partial&&Object.keys(partial).length){
            useful=true;assert(Object.values(partial).every(o=>o.design&&Number.isFinite(o.score)&&e.nativeCapabilities.nativeDesignAllowed(k,o.design)));
        }
        done=result.done;
    }
    assert(useful,'no fully scored candidate preserved before ranking completion');
    assert(done,'slow candidate ranking never completed');
});
check('transient empty shortlist does not erase in-flight approved remote attraction search',()=>{
    const {p,e,request,ready,profile,snap}=networkFixture('bridge',36);
    request();for(let i=0;i<3;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);}
    e.networkExpansion.request([],profile,200000,snap);
    assert(ready(),e.networkExpansion.status());
    assert(e.networkExpansion.readyPlan(snap,200000,true));assert.equal(p.actions.length,0);
});
check('gravity composer can generate an energy-checked native loop after a meaningful principal drop, not only launched designs',()=>{
    const {p,e,kind}=composerFixture(),k=kind(15),old=p.ctx.getTrackSegment;
    p.ctx.getTrackSegment=t=>{
        const seg=old(t);
        if(t===40||t===41)return {...seg,beginSlope:25,endSlope:-25,beginZ:0,endZ:0,elements:[{x:0,y:0,z:0}],countsAsInversion:true};
        return seg;
    };
    const loops=[];
    for(let i=0;i<24;i++){const d=e.courseComposer.compose(k,i,0);if(d&&d.inversions>0)loops.push(d);}
    assert(loops.length>0,'no native loop candidate from gravity composer');
    for(const d of loops){
        assert(d.physics.ok&&d.physics.firstDrop>=22&&e.nativeCapabilities.nativeDesignAllowed(k,d));
        assert(d.steps.some(t=>t.type===40||t.type===41));
    }
});
// v0.32.1: field-reported stranded BUSY and independent open-ride teaching.
check('v030 ready remote attraction returns from the asynchronous catalog exactly once',()=>{
    const {p,e,st,ready,request}=networkFixture('bridge',36);
    request();assert(ready(),e.networkExpansion.status());
    st.noSiteRounds=2;st.rideDryRounds=2;e.runtimeJobs.slicedRuntime=true;
    const snap=e.parkAnalysis.analyse();
    assert(e.networkExpansion.readyPlan(snap,200000,true),'reserved network present');
    let results=[];
    const result=e.constructionPlanner.constructionPlan(snap,x=>results.push(x));
    assert.equal(result,e.workScheduler.PLAN_PENDING);
    for(let i=0;i<500&&!results.length&&e.workScheduler.planningContinuation;i++){
        const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;
        p.dt.ticksElapsed++;q.fn();
    }
    assert.equal(results.length,1,st.trace.slice(0,12).join(' | '));
    assert(results[0]&&results[0].networkExpansion,JSON.stringify(results[0]));
    assert(!st.busy&&!e.workScheduler.planningContinuation);
    assert.equal(p.actions.length,0);
});
check('v030 watchdog releases only an orphaned proposal, not live native work',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,st=e.parkState.state;
    st.running=true;st.cycles=41;
    const r=e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    e.workScheduler.schedulePlanning(()=>{});
    e.centralEngine.tick(); // popped continuation failed to deliver/schedule
    assert(!st.busy&&st.running&&r.choice==='Deferred orphaned proposal');
    assert(r.events.some(x=>x.includes('WATCHDOG')));
    assert.equal(p.actions.length,0);
    st.busy=true;e.learningAccess.begin({maintenance:true,args:{ride:4}});
    p.dt.ticksElapsed++;e.progressWatchdog.pump();p.dt.ticksElapsed+=4097;e.progressWatchdog.pump();
    assert(st.busy&&e.progressWatchdog.status().includes('protected'));
    e.lifecycle.finish();assert(!st.busy);
});
check('v030 player stop releases a lost planning lease and start works again',()=>{
    const p=sandbox(testBuild),e=p.env.__testEngines,st=e.parkState.state;
    st.running=true;st.cycles=41;
    e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    e.workScheduler.schedulePlanning(()=>{});e.workScheduler.planningContinuation=null;
    e.lifecycle.stop('Stopped by player.');assert(!st.busy&&!st.running);
    assert(e.lifecycle.start('Restarted',false));assert(st.running);
});
check('v030 Learn design on an open native-tested ride during active proposal or unrelated native work',()=>{
    const {p,e,r,st}=qualityFixture();teacherResult(r);r.status='open';r.isEmpty=false;r.guestCount=12;
    e.workScheduler.schedulePlanning(()=>{});
    const result=e.trainingAcademy.mark(r,'learn');
    assert(result.includes('Learned verified design'),result);
    assert(st.running&&st.busy&&e.workScheduler.planningContinuation&&r.status==='open');
    e.workScheduler.cancelPlanning();st.busy=true;e.learningAccess.begin({maintenance:true,args:{ride:r.id+1}});
    assert(e.trainingAcademy.mark(r,'learn').includes('Learned verified design'));
    assert(st.busy&&r.status==='open'&&e.globalMemory.snapshot().teachings.length===1);
    assert.equal(p.actions.length,0);
});
check('v030 same-ride native work queues a lesson until verification and never changes ride status',()=>{
    const {p,e,r,st}=qualityFixture();teacherResult(r);r.status='open';
    st.busy=true;e.learningAccess.begin({maintenance:true,args:{ride:r.id}});
    const result=e.trainingAcademy.mark(r,'learn');assert(result.includes('Queued'),result);
    assert(!e.globalMemory.snapshot().teachings);
    e.trainingAcademy.pump();assert(!e.globalMemory.snapshot().teachings);
    e.lifecycle.finish();r.flags=0;e.trainingAcademy.pump();assert(!e.globalMemory.snapshot().teachings);
    teacherResult(r);e.trainingAcademy.pump();assert(e.globalMemory.snapshot().teachings.length===1);
    assert(e.trainingAcademy.queuedStatus().includes('Learned verified design'));
    assert(r.status==='open'&&st.running);assert.equal(p.actions.length,0);
});
check('v030 queued lesson cannot survive deletion or park change and no disabled learning write',()=>{
    const {p,e,r,st}=qualityFixture();teacherResult(r);r.status='open';
    st.busy=true;e.learningAccess.begin({maintenance:true,args:{ride:r.id}});
    assert(e.trainingAcademy.mark(r,'learn').includes('Queued'));
    e.trainingAcademy.observe({action:'ridecreate',args:{},result:{ride:r.id,error:0}});
    e.lifecycle.finish();e.trainingAcademy.pump();assert(!e.globalMemory.snapshot().teachings);
    st.globalLearning=false;assert(e.trainingAcademy.mark(r,'learn').includes('Enable global learning'));assert(!e.globalMemory.snapshot().teachings);
    st.globalLearning=true;st.busy=true;e.learningAccess.begin({maintenance:true,args:{ride:r.id}});
    assert(e.trainingAcademy.mark(r,'learn').includes('Queued'));
    e.lifecycle.resetPark();e.trainingAcademy.pump();assert(!e.globalMemory.snapshot().teachings);
});
check('v030 passive track observer learns native geometry during unrelated planning and invalidates revision on edits',()=>{
    const {p,e,r,st}=qualityFixture();teacherResult(r);r.status='open';
    e.workScheduler.schedulePlanning(()=>{});
    for(let i=0;i<40;i++){p.dt.ticksElapsed+=4;e.trackObserver.pump();}
    assert(e.trackObserver.summary().includes('1 new measured layouts'),e.trackObserver.summary());
    assert(st.busy&&e.workScheduler.planningContinuation);
    const old=e.playerTrackObserver.info(r.id).revision;
    e.playerTrackObserver.observe({action:'trackplace',args:{ride:r.id},result:{error:0}});
    assert(e.playerTrackObserver.info(r.id).revision>old);
    assert.equal(e.playerTrackObserver.info(r.id).source,'player');
    assert.equal(p.actions.length,0);
});
check('v030 cancel teaching restores previous AI state and never starts previously stopped AI',()=>{
    const {e,r,st}=qualityFixture();teacherResult(r);r.status='open';
    assert(e.trainingAcademy.begin(r).includes('AI paused'));assert(!st.running);
    assert(e.trainingAcademy.cancel().includes('AI resumed'));assert(st.running);
    st.running=false;assert(e.trainingAcademy.begin(r).includes('AI paused'));
    assert(e.trainingAcademy.cancel().includes('stays stopped'));assert(!st.running);
});

// v0.32.1: new field regression cases (synthetic equivalents, no private park data).
check('v031 closed ride with moving or unobservable test trains cannot mutate track',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';a.retire=true;a.failedRatings=[320,120,60];
    r.vehicles=[123];const car={id:123,ride:r.id,status:'travelling',velocity:5000};p.map.getEntity=id=>id===123?car:null;
    assert(!e.rideEditSafety.safe(r));e.qualityRenovation.run({asset:a});
    assert(!p.actions.some(x=>x[0]==='execute'&&['trackplace','trackremove'].includes(x[1])));
    assert(!a.repairJournal&&!a.qualityAttempts);car.velocity=0;assert(!e.rideEditSafety.safe(r));
    car.status='waiting_for_passengers';assert(e.rideEditSafety.safe(r));delete car.velocity;assert(!e.rideEditSafety.safe(r));
    r.vehicles=[];assert(e.rideEditSafety.safe(r));
});
check('v031 vehicle movement after edit quote prevents native track mutation',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';a.retire=true;a.failedRatings=[320,120,60];
    const query=p.ctx.queryAction;
    p.ctx.queryAction=(act,args,cb)=>{if(act==='trackremove'){r.vehicles=[123];p.map.getEntity=()=>({id:123,ride:r.id,status:'travelling',velocity:5000});}query(act,args,cb);};
    e.qualityRenovation.run({asset:a});
    assert(a.repairProtected&&a.repairJournal);
    assert(!p.actions.some(x=>x[0]==='execute'&&x[1]==='trackremove'));
});
check('v031 AI edit incident with exact original geometry is eligible for bounded native diagnostic retest',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';a.repairJournal={kind:'quality',fingerprint:a.fingerprint,removed:[],added:[]};
    r.flags|=1<<10;e.incidentRecovery.poll();
    const x=p.parkStorage[incidentKey].rides[r.id];assert.equal(x.cause,'edit');
    r.flags&=~(1<<10);const plan=e.incidentRecovery.plan();
    assert(plan&&plan.op==='test',JSON.stringify(plan));assert(!a.repairJournal&&!a.repairProtected);
    e.incidentRecovery.run(plan);assert.equal(r.status,'testing');assert(e.incidentRecovery.holds(r.id));
});
check('v031 incomplete or ambiguous AI edit incident retains journal and never retests or demolishes',()=>{
    const {p,e,r,a}=qualityFixture();r.status='closed';a.repairJournal={kind:'quality',fingerprint:a.fingerprint,launch:{stage:'pending'}};
    r.flags|=1<<10;e.incidentRecovery.poll();r.flags&=~(1<<10);
    assert.equal(e.incidentRecovery.plan(),null);assert(a.repairJournal);assert(e.incidentRecovery.holds(r.id));
    assert(!p.actions.some(x=>x[0]==='execute'&&['ridedemolish','trackplace','trackremove','ridesetstatus'].includes(x[1])));
});
check('v031 packed dry volume retains elevated and underground candidates, water excludes underground',()=>{
    const p=sandbox(testBuild,{size:35}),e=p.env.__testEngines;
    const surface={type:'surface',baseZ:112,clearanceZ:112,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true};
    const track={type:'track',baseZ:112,clearanceZ:160,isGhost:false};
    p.map.getTile=()=>({elements:[surface,track]});const c=e.spatialAwareness.live({x:8,y:8});
    const zs=e.spatialOpportunity.layers(c,0);
    assert(zs.some(z=>z>=160),JSON.stringify(zs));assert(zs.some(z=>z+32<=112),JSON.stringify(zs));assert(!zs.includes(112));
    surface.waterHeight=144;const wet=e.spatialAwareness.live({x:8,y:8});
    assert(e.spatialOpportunity.layers(wet,0).every(z=>z>=144));
    const choices=e.spatialOpportunity.shortlist([{p:{x:1,y:1},band:'surface',score:100},{p:{x:2,y:2},band:'above',score:20},{p:{x:3,y:3},band:'below',score:10}]);
    assert.equal(choices.length,3);
});
check('v032 concrete coaster opportunity does not depend on failed-round quotas or generic free patch',()=>{
    const {p,e,st,r,a}=qualityFixture();const k=e.inventory.catalogKind(r.type),item={kind:k,design:a.design,object:0,priority:3,score:100},s=e.parkAnalysis.analyse();
    st.spaceMisses=0;st.noSiteRounds=0;st.coasterSearchRounds=0;st.landExpansion=true;
    const roots=[{x:5,y:5,z:16}];
    assert(e.landNecessity.witness(roots));
    for(let i=0;i<3;i++){st.profile=i;assert(e.investmentDecision.canExplore([item],1000000));assert(e.landNecessity.coasterShortage(item,1000000,s));}
    assert(!e.investmentDecision.canExplore([{...item,design:null}],1000000));
    st.landExpansion=false;assert(!e.investmentDecision.canExplore([item],1000000));
});
check('v031 geometry-derived launch rejection preserves restricted scenarios and proven native special types',()=>{
    const {p,e,a}=qualityFixture({type:15,launch:true});
    const k=e.inventory.catalogKind(15),d=a.design;assert(e.launchQuality.plainSpike(d));assert(e.launchQuality.inversionCapable(k));
    assert(e.launchQuality.evaluate(k,d).reject);assert(!e.launchQuality.evaluate(e.inventory.catalogKind(42),d).reject);
    const good={...d,library:true,referenceRatings:[600,650,300]};assert(!e.launchQuality.evaluate(k,good).reject);
    const flags=p.park.getFlag;p.park.getFlag=k=>k==='forbidHighConstruction'||flags(k);
    assert(!e.launchQuality.evaluate(k,d).reject);
});


// v0.32.1: same concrete growth choices and research eligibility across profiles.
check('v032 actual mixed land and rights acquisition needs no failed placement rounds in any profile',()=>{
    for(let i=0;i<3;i++){
        const f=districtFixture(),{p,e,st,root,profile}=f;
        st.profile=i;st.spaceMisses=st.noSiteRounds=st.coasterSearchRounds=0;
        const item={kind:e.inventory.catalogKind(21),object:0,design:null,score:100,priority:3};
        p.park.research.inventedItems=[{type:'ride',rideType:21,category:'gentle',object:0}];
        const snap=e.parkAnalysis.analyse();
        const plan=e.landPurchasePlanner.landPurchasePlan([item],[root],profile,200000,snap,true);
        assert(plan&&plan.project&&plan.project.item.kind.type===21,st.trace.slice(0,10).join(' | '));
        assert(plan.steps.some(t=>t.setting===0)&&plan.steps.some(t=>t.setting===1),plan.label);
        equal(plan.landLimit,200000-plan.buildCost);
        assert.equal(e.landPurchasePlanner.validateCandidate(plan,snap,200000),'ok',plan.label);
        assert.equal(p.actions.length,0);
    }
});
check('v032 project comparison considers total investment, actual corridor and mixed rights, not mode or misses',()=>{
    const p=sandbox(testBuild,{park:{landPrice:500,constructionRightsPrice:100,cash:1000000}}),e=p.env.__testEngines,st=e.parkState.state;
    const k=e.inventory.catalogKind(21),item={kind:k,score:100,priority:2},site={origin:{x:12,y:12},paths:[],footprint:[{x:12,y:12}]};
    const owned={construction:true,decisionItem:item,kind:k,site,z:16,estimatedCost:8000,label:'Owned'};
    const mixed={landPurchase:true,steps:[{setting:0,p:{x:10,y:11}},{setting:1,p:{x:9,y:11}}],buildCost:10000,project:{item,site,z:80,accessPlan:{route:[{p:{x:9,y:11},z:80}]}},label:'Land and rights'};
    const rights={...mixed,steps:[{setting:1,p:{x:9,y:11}}],buildCost:9000,label:'Rights only'};
    const snapshot=e.parkAnalysis.analyse();
    for(let j=0;j<3;j++){st.profile=j;assert.equal(e.investmentDecision.choose([mixed,rights,owned],200000,snapshot,false),owned);assert.equal(e.investmentDecision.choose([mixed,rights],200000,snapshot,false),rights);assert.equal(e.landGeometry.landQuoteLimit(20000,13000,j,{scarce:false},0),7000);}
    const desired={...mixed,project:{...mixed.project,item:{...item,score:240,priority:4}}};
    assert.equal(e.investmentDecision.choose([owned,desired],200000,snapshot,false),desired);
    assert.equal(e.investmentDecision.choose([desired],9000,snapshot,false),null);
});
check('v032 real R&D category priority masks are identical across AI profiles with equal park needs',()=>{
    const p=sandbox(testBuild,{park:{cash:1000000}}),e=p.env.__testEngines,st=e.parkState.state;
    p.env.scenario.objective={type:'none'};
    const pending=[{type:'ride',category:'gentle',rideType:21,object:0},{type:'ride',category:'thrill',rideType:37,object:0},{type:'ride',category:'rollercoaster',rideType:15,object:0},{type:'ride',category:'water',rideType:8,object:0},{type:'ride',category:'transport',rideType:6,object:0},{type:'ride',category:'shop',rideType:28,object:1},{type:'scenery',category:'scenery',object:5}];
    p.park.research.uninventedItems=pending;p.park.research.priorities=[];const s=e.parkAnalysis.analyse();
    let masks=[];for(let i=0;i<3;i++){st.profile=i;let plan=e.research.researchPlan(s);assert(plan);masks.push(plan.args.priorities);assert.equal(plan.args.fundingAmount,3);}
    assert.equal(new Set(masks).size,1);const rows=e.researchIntelligence.ranks(['transport','gentle','rollercoaster','thrill','water','shop','scenery'],pending,s);assert.equal(rows.length,7);
});
check('v032 R&D prioritizes neglected categories and actual queues, no style-specific category exclusion',()=>{
    const p=sandbox(testBuild,{park:{cash:1000000,guests:200}}),e=p.env.__testEngines,st=e.parkState.state;
    p.env.scenario.objective={type:'none'};
    const cats=['transport','gentle','rollercoaster','thrill','water','shop','scenery'],pending=[{type:'ride',category:'gentle',rideType:21,object:0},{type:'ride',category:'thrill',rideType:37,object:0},{type:'ride',category:'rollercoaster',rideType:15,object:0}];
    p.park.research.inventedItems=[{type:'ride',category:'rollercoaster',rideType:52,object:1},{type:'ride',category:'rollercoaster',rideType:4,object:2}];
    const ss=e.parkAnalysis.analyse(),score=(c)=>e.researchIntelligence.ranks(cats,pending,ss).find(x=>x.cat===c).score;
    const before=score('gentle');
    for(let i=0;i<5;i++){p.park.research.inventedItems.push({type:'ride',category:'rollercoaster',rideType:15,object:10+i});e.researchIntelligence.ranks(cats,pending,ss);}
    assert(score('gentle')>before);assert(score('gentle')>score('rollercoaster'));
    const thrillBefore=score('thrill');
    p.map.rides.push({type:26,classification:'ride',status:'open',stations:[{queueTime:120}],profit:1000});
    assert(score('thrill')>thrillBefore);
    for(let i=0;i<3;i++){st.profile=i;assert(e.researchIntelligence.ranks(cats,pending,ss).some(x=>x.cat==='gentle'));}
});
check('v032 background acquisition search remains read-only and survives unrelated direct construction reset',()=>{
    const {p,e,st,root,profile,snapshot}=liveDistrictFixture();
    const item={kind:e.inventory.catalogKind(21),object:0,score:100,priority:2};
    st.spaceMisses=st.noSiteRounds=st.coasterSearchRounds=0;
    assert(e.landSearchState.enqueue([item],[root],profile,200000,snapshot,true));
    const job=e.landSearchState.checkpoint([item],[root],profile,true);e.landSearchState.pump();assert(job.slices>0);
    e.corridorState.resetCorridor(true);assert.equal(e.landSearchState.checkpoint([item],[root],profile,true),job);
    e.corridorState.resetCorridor();assert(!e.landSearchState.inProgress());assert.equal(p.actions.length,0);
});

check('v032 real owned project is preferred to an expensive purchase while its geometry is still valid',()=>{
    const p=sandbox(testBuild,{size:35,park:{landPrice:500,constructionRightsPrice:100,cash:800000}}),e=p.env.__testEngines;
    p.park.bankLoan=0;p.park.guests=0;p.park.research.stage='finished_all';
    p.park.research.inventedItems=[{type:'ride',rideType:21,category:'gentle',object:0}];
    p.plugin.main();p.api.state.profile=2;p.api.state.dry=true;
    const plan=p.api.constructionPlan(p.api.analyse(),null);
    assert(plan&&plan.construction&&plan.kind.type===21,JSON.stringify(plan));
    p.api.state.dry=false;p.api.state.running=true;p.api.restorePark();
    e.investmentDecision.noteOwned(plan);
    const land={landPurchase:true,label:'Expensive external site',steps:[{setting:0,p:{x:28,y:28}}],buildCost:plan.estimatedCost+10000,project:{item:plan.decisionItem,site:plan.site,z:plan.z}};
    assert(e.investmentDecision.liveOwned(plan,200000));
    assert(!e.landNecessity.heldFor(land,[],200000,p.api.analyse()));
    assert.equal(e.investmentDecision.ownedAlternative(land,200000,p.api.analyse()),plan);
    for(const t of plan.site.footprint)p.setTile(t.x,t.y,[{type:'large_scenery',baseZ:0,clearanceZ:240,isGhost:false}]);
    assert(!e.investmentDecision.liveOwned(plan,200000));
    assert(!e.landNecessity.heldFor(land,[],200000,p.api.analyse()));
});


function unifiedSaleFixture(){
    const f=liveDistrictFixture(),{p,e,st,tiles}=f;
    const g=(seq)=>({type:'entrance',baseZ:80,clearanceZ:128,direction:2,sequence:seq,object:0,footpathSurfaceObject:0,footpathObject:65535,isGhost:false});
    for(const [y,seq] of [[10,0],[11,1],[9,2]]){let es=tiles.get('2,'+y);es.splice(1);es.push(g(seq));}
    tiles.get('3,10')[1].edges=5;
    for(let y=1;y<30;y++)for(let x=1;x<30;x++)e.spaceAtlas.atlasObserve({x,y},p.map.getTile(x,y).elements);
    const item={kind:e.inventory.catalogKind(21),object:0,design:null,score:180,priority:3};
    return Object.assign(f,{item,request:()=>e.networkExpansion.request([item],f.profile,200000,f.snapshot)});
}
check('v0321 unified connected space search can buy land AND rights from the same real entrance graph',()=>{
    const f=unifiedSaleFixture(),{p,e,st,tiles,item,snapshot,request}=f;
    assert(Object.values(e.spaceAtlas.spaceAtlas.sectors).some(b=>Object.values(b.saleCells||{}).some(c=>c.landOffered)));
    assert(!Object.values(e.spaceAtlas.spaceAtlas.sectors).some(b=>Object.values(b.cells).some(c=>c.x>=10&&c.owned)));
    request();
    let plan=null;
    for(let i=0;i<10000&&!plan;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);if(i%25===0||e.networkExpansion.status().includes('Ready:'))plan=e.networkExpansion.readyPlan(snapshot,200000,false);}
    assert(plan&&plan.networkPurchase&&plan.landPurchase&&plan.project.accessPlan,e.networkExpansion.status());
    assert(plan.steps.some(t=>t.setting===0)&&plan.steps.some(t=>t.setting===1),plan.label);
    assert(plan.project.accessPlan.route.every(t=>!t.terrain||tiles.get(t.p.x+','+t.p.y)[0].hasOwnership||plan.steps.some(q=>q.setting===0&&q.p.x===t.p.x&&q.p.y===t.p.y)));
    assert.equal(e.landPurchasePlanner.validateCandidate(plan,snapshot,200000),'ok',plan.label);
    assert.equal(e.landPurchasePlanner.validateCandidate(plan,snapshot,1),'budget');
    assert.equal(p.actions.length,0);assert.equal(e.mapSurvey.landPreview,null);
    // Loss of an actual reciprocal path to the park gate invalidates the plan.
    tiles.get('4,10').splice(1);
    assert.equal(e.landPurchasePlanner.validateCandidate(plan,snapshot,200000),'changed');
});
check('v0321 unrelated ride completion leaves a live network search intact',()=>{
    const {p,e,request,ready,snap}=networkFixture('bridge',36);
    request();for(let i=0;i<8;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);}
    const before=e.networkExpansion.status();assert(before.includes('connected paths'),before);
    e.networkExpansion.noteBuilt(e.inventory.catalogKind(37));
    assert.equal(e.networkExpansion.status(),before);
    assert(ready());assert(e.networkExpansion.readyPlan(snap,200000,false));
});
check('v0321 acquisition has no special ownership vote when total project costs and demand are equal',()=>{
    const p=sandbox(testBuild,{park:{cash:1000000,landPrice:500,constructionRightsPrice:100}}),e=p.env.__testEngines,k=e.inventory.catalogKind(21);
    const item={kind:k,score:150,priority:3},site={origin:{x:10,y:10},paths:[],footprint:[{x:10,y:10}]};
    const owned={construction:true,decisionItem:item,kind:k,site,z:16,estimatedCost:10000,label:'Existing land'};
    const buy={landPurchase:true,steps:[{setting:0,p:{x:9,y:11}},{setting:1,p:{x:8,y:11}}],buildCost:9400,project:{item,site,z:16},label:'Expand'};
    const ss=e.parkAnalysis.analyse();
    assert.equal(e.investmentDecision.evaluate(owned,200000,ss).value,e.investmentDecision.evaluate(buy,200000,ss).value);
    assert.equal(e.investmentDecision.choose([buy,owned],200000,ss,false),buy);
    assert.equal(e.investmentDecision.choose([owned,buy],200000,ss,false),owned);
    assert.equal(e.investmentDecision.choose([owned,{...buy,buildCost:9000}],200000,ss,false).landPurchase,true);
    assert(!e.landNecessity.heldFor(buy,[],200000,ss));
});

check('v0321 researched own coaster can reserve purchase and a connected route in a packed park with zero search failures',()=>{
    const f=unifiedSaleFixture(),{p,e,st,tiles,snapshot,profile}=f;
    const c=composerFixture();p.ctx.getTrackSegment=c.p.ctx.getTrackSegment;
    // Concrete descriptor-generated closed course; never substitute a fake flat kind.
    const k=e.inventory.catalogKind(4);assert(k.cat==='rollercoaster');
    const choices=e.courseComposer.options(k,500000).sort((a,b)=>e.designShortlist.footprintArea(k,a)-e.designShortlist.footprintArea(k,b));
    assert(choices.length,'no real course geometry');
    const d=choices[0];assert(d.steps.length>12);
    p.park.research.inventedItems=[{type:'ride',rideType:4,category:'rollercoaster',object:0}];
    st.spaceMisses=st.noSiteRounds=st.coasterSearchRounds=0;
    const item={kind:k,object:0,design:d,score:295,priority:4.85};
    e.networkExpansion.request([item],profile,500000,snapshot);
    let plan=null;
    for(let i=0;i<18000&&!plan;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(500000);if(e.networkExpansion.status().includes('Ready:'))plan=e.networkExpansion.readyPlan(snapshot,500000,false);}
    assert(plan&&plan.networkPurchase&&plan.project.item.kind.type===4,e.networkExpansion.status()+' | area '+e.designShortlist.footprintArea(k,d));
    assert(plan.steps.some(t=>t.setting===0)&&plan.steps.some(t=>t.setting===1),plan.label);
    assert.equal(e.landPurchasePlanner.validateCandidate(plan,snapshot,500000),'ok',plan.label);
    assert.equal(p.actions.length,0);
    st.landExpansion=false;assert.equal(e.landPurchasePlanner.validateCandidate(plan,snapshot,500000),'changed');st.landExpansion=true;
    // Run the real purchase executor against a native-action simulation, then
    // require the SAME coaster and the SAME route to remain reserved.
    p.ctx.queryAction=(act,args,cb)=>{assert.equal(act,'landbuyrights');p.actions.push(['query',act,args]);cb({error:0,cost:args.setting===0?500:100});};
    p.ctx.executeAction=(act,args,cb)=>{
        assert.equal(act,'landbuyrights');p.actions.push(['execute',act,args]);
        const g=tiles.get(args.x1/32+','+args.y1/32)[0];g.hasConstructionRights=true;g.hasOwnership=args.setting===0;g.ownership=g.hasOwnership?2:1;
        const cost=args.setting===0?500:100;p.park.cash-=cost;cb({error:0,cost});
    };
    e.runtimeJobs.slicedRuntime=false;e.landPurchaseExecutor.runLandPurchase(plan);
    assert(st.expansionProject&&st.expansionProject.item.design.signature===d.signature,st.decision);
    assert.equal(p.actions.filter(a=>a[0]==='execute').length,plan.steps.length);
    assert.equal(p.actions.filter(a=>a[0]==='query').length,plan.steps.length*2);
    const follow=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());
    assert(follow&&follow.landCorridor&&follow.project.item.kind.type===4,st.trace.slice(0,8).join(' | '));
    equal(follow.route,plan.project.accessPlan.route);
});
check('v0322 R&D prioritizes the missing drink facility across every profile and restores dynamic categories after unlock',()=>{
    const p=sandbox(testBuild,{park:{cash:1000000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    const item=(t,o,c='shop')=>({type:'ride',rideType:t,object:o,category:c});
    const food=item(28,1),wc=item(36,2),drink=item(30,3),coaster=item(4,4,'rollercoaster'),thrill=item(37,5,'thrill');
    p.park.research.inventedItems=[food,wc];p.park.research.uninventedItems=[drink,coaster,thrill];p.park.research.priorities=['rollercoaster'];
    p.env.scenario.objective={type:'none'};st.finance=false;st.staffing=false;st.marketing=false;st.parkControl=false;st.guestAwareness=false;
    for(let i=0;i<3;i++){
        st.profile=i;
        const s=e.parkAnalysis.analyse(),basic=e.researchIntelligence.basics(),plan=e.research.researchPlan(s);
        assert(basic.priority&&basic.rows[1].actionable);assert(!basic.rows[0].actionable&&!basic.rows[2].actionable);
        assert(plan.basicResearch&&plan.args.priorities===32&&plan.args.fundingAmount===3);
        assert.equal(e.decision.decide(s,false,()=>assert.fail('must not begin slow placement')).action,'parksetresearchfunding');
        assert.equal(e.workScheduler.planningContinuation,null);assert.equal(p.actions.length,0);
    }
    p.park.research.inventedItems.push(drink);p.park.research.uninventedItems=[coaster,thrill];p.park.research.priorities=['shop'];
    const plan=e.research.researchPlan(e.parkAnalysis.analyse());
    assert(plan&&!plan.basicResearch&&!(plan.args.priorities&32)&&(plan.args.priorities&12||plan.args.priorities&16));
    assert(e.researchIntelligence.basics().rows[1].buildMissing);
});
check('v0322 unavailable facilities and already operating facilities do not block R&D; multi-type shop entries count',()=>{
    const p=sandbox(testBuild,{park:{cash:1000000},rides:[{id:7,type:28,status:'open',classification:'stall'}]}),e=p.env.__testEngines;
    const foodDrink={type:'ride',object:9,rideType:28,category:'shop'},coaster={type:'ride',object:4,rideType:4,category:'rollercoaster'};
    const orig=p.ctx.getAllObjects;p.ctx.getAllObjects=t=>t==='ride'?[{index:9,identifier:'test.combined',rideType:[28,30]}]:orig(t);
    p.park.research.inventedItems=[foodDrink];p.park.research.uninventedItems=[coaster];
    const b=e.researchIntelligence.basics();assert(b.rows[0].open===1&&b.rows[1].researched&&b.rows[2].missing&&!b.rows[2].actionable&&!b.priority);
    assert.equal(e.research.researchPlan(e.parkAnalysis.analyse()).args.priorities,4);
    p.park.research.inventedItems=[];p.park.research.uninventedItems=[coaster,foodDrink];
    const b2=e.researchIntelligence.basics();assert(!b2.rows[0].missing&&b2.rows[1].actionable&&b2.priority);
    p.park.research.stage='finished_all';
    assert(!e.researchIntelligence.basics().priority);
});
check('v0322 researched missing drink stall beats ordinary rides without waiting for guest thoughts',()=>{
    for(let profile=0;profile<3;profile++){
        const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0,guests:200},rides:[{id:1,type:28,status:'open',classification:'stall'},{id:2,type:36,status:'open',classification:'stall'},{id:3,type:21,status:'open',classification:'ride',stations:[]}]}),e=p.env.__testEngines,st=e.parkState.state;
        p.park.research.stage='finished_all';
        p.park.research.inventedItems=[{type:'ride',category:'shop',rideType:30,object:1},{type:'ride',category:'gentle',rideType:26,object:0}];
        p.plugin.main();st.profile=profile;st.dry=true;st.guestAwareness=false;
        const plan=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse(),null);
        assert(plan&&plan.construction&&plan.kind.type===30&&plan.priority>=7,st.trace.slice(0,20).join(' | '));
        assert.equal(p.actions.length,0);
        p.map.rides.push({id:4,type:30,status:'closed',classification:'stall'});
        assert(!e.researchIntelligence.basics().rows[1].buildMissing);
    }
});
check('v0322 live central round hands off a finished remote project before planning deadline exactly once',()=>{
    const {p,e,st,ready,request}=networkFixture('bridge',36);
    p.park.bankLoan=0;p.park.research.stage='finished_all';
    st.staffing=st.finance=st.marketing=st.parkControl=st.research=false;
    st.selfReview=false;st.autoRepair=false;st.preventiveMaintenance=false;
    p.env.scenario.objective={type:'none'};
    request();assert(ready(),e.networkExpansion.status());
    e.runtimeJobs.slicedRuntime=true;
    st.lastTick=p.dt.ticksElapsed;
    e.centralEngine.cycle(false);
    assert(e.workScheduler.planningContinuation,st.trace.slice(0,20).join(' | '));
    const r=e.roundMonitor.latestRound();assert.equal(r.choice,'Pending');
    // Background was ready, but full foreground ranking has not completed.
    p.dt.ticksElapsed+=32-p.dt.ticksElapsed%32;
    e.centralEngine.tick();
    assert(r.events.some(x=>x.includes('READY HANDOFF')),r.events.join(' | '));
    assert(r.choice.includes('Access for'),r.choice);
    assert(!e.workScheduler.planningContinuation);
    assert(p.actions.some(a=>a[0]==='query'),JSON.stringify(p.actions));
    assert.equal(r.events.filter(x=>x.includes('CHOSEN')).length,1);
});
check('v0322 deadline dispatches already evaluated direct geometry, never just rotates away a valid plan',()=>{
    const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0},rejectQuery:true}),e=p.env.__testEngines,st=e.parkState.state;
    p.park.research.stage='finished_all';p.park.research.inventedItems=[{type:'ride',category:'gentle',rideType:21,object:0}];
    p.env.scenario.objective={type:'none'};p.plugin.main();st.profile=2;st.dry=true;
    const plan=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse(),null);
    assert(plan&&plan.construction);
    st.dry=false;st.running=true;st.staffing=st.finance=st.research=st.parkControl=st.marketing=false;st.selfReview=false;st.lastTick=p.dt.ticksElapsed;
    e.runtimeJobs.slicedRuntime=true;e.centralEngine.cycle(false);
    assert(e.workScheduler.planningContinuation,st.trace.join(' | '));
    e.investmentDecision.noteOwned(plan);
    assert(e.investmentDecision.readyChoice(e.parkAnalysis.analyse(),200000,false));
    const r=e.roundMonitor.latestRound();
    p.dt.ticksElapsed+=1201;e.centralEngine.tick();
    assert(r.events.some(x=>x.includes('DEADLINE HANDOFF')),r.events.join(' | '));
    assert(r.choice.includes('Build'),r.choice);
    assert(p.actions.some(a=>a[0]==='query'&&a[1]==='ridecreate'),JSON.stringify(p.actions));
    assert.equal(p.actions.filter(a=>a[0]==='execute').length,0);
    assert(!e.workScheduler.planningContinuation);
});
check('v0322 cached direct geometry invalidates on player edits and native research changes',()=>{
    const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    p.park.research.stage='finished_all';p.park.research.inventedItems=[{type:'ride',category:'gentle',rideType:21,object:0}];
    p.plugin.main();st.profile=2;st.dry=true;
    const plan=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse(),null);assert(plan&&plan.construction);
    st.dry=false;st.running=true;e.investmentDecision.noteOwned(plan);
    assert(e.investmentDecision.readyChoice(e.parkAnalysis.analyse(),200000,false));
    const original=p.park.research.inventedItems;p.park.research.inventedItems=[];
    assert.equal(e.investmentDecision.readyChoice(e.parkAnalysis.analyse(),200000,false),null);
    p.park.research.inventedItems=original;
    for(const t of plan.site.footprint)p.setTile(t.x,t.y,[{type:'large_scenery',baseZ:0,clearanceZ:240,isGhost:false}]);
    assert.equal(e.investmentDecision.readyChoice(e.parkAnalysis.analyse(),200000,false),null);
    assert.equal(p.actions.length,0);
});

function orchestrationFixture(deferQuery=false){
    const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0},deferQuery,
      rides:[{id:10,type:28,status:'open',classification:'stall'},{id:11,type:36,status:'open',classification:'stall'},{id:12,type:26,status:'open',classification:'ride',name:'Existing ride',stations:[]}]}),e=p.env.__testEngines,st=e.parkState.state;
    const item=(t,o,c='shop')=>({type:'ride',rideType:t,object:o,category:c});
    p.park.research.inventedItems=[item(21,0,'gentle'),item(28,1),item(36,2)];
    p.park.research.uninventedItems=[item(4,4,'rollercoaster')];
    p.park.research.priorities=['rollercoaster'];p.park.research.funding=3;
    p.env.scenario.objective={type:'none'};
    p.plugin.main();p.api.restorePark();st.running=true;st.profile=2;st.research=true;
    st.staffing=st.finance=st.marketing=st.parkControl=false;
    st.ridePrices=st.shopPrices=st.entryPrices=false;
    st.selfReview=st.pathCleanup=st.incidentRecoveryEnabled=st.adaptiveQueues=st.preventiveMaintenance=false;
    st.lastTick=st.lastReviewTick=p.dt.ticksElapsed;
    const execute=p.ctx.executeAction;
    p.ctx.executeAction=(action,args,cb)=>{if(action==='parksetresearchfunding'){
        p.park.research.priorities=['transport','gentle','rollercoaster','thrill','water','shop','scenery'].filter((_,i)=>args.priorities&(1<<i));
    }else if(action==='ridesetprice')p.map.getRide(args.ride).price[args.isPrimaryPrice?0:1]=args.price;
    else if(action==='parksetentrancefee')p.park.entranceFee=args.value;
    execute(action,args,cb);};
    e.centralEngine.cycle(false);
    assert(e.workScheduler.planningContinuation&&st.busy,st.trace.slice(0,20).join(' | '));
    const r=e.roundMonitor.latestRound();
    return {p,e,st,r,item};
}
check('v0330 research changes take a real native interlude and resume the identical foreground continuation',()=>{
    const {p,e,st,r,item}=orchestrationFixture(true);
    p.park.research.uninventedItems.push(item(30,3));
    const q=e.workScheduler.planningContinuation,original=q.fn;
    let resumed=0;q.fn=()=>{resumed++;original();};
    for(let i=0;i<8&&!p.ctx.pendingQuery;i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert(p.actions.some(a=>a[0]==='query'&&a[1]==='parksetresearchfunding'),r.events.join(' | '));
    assert(st.busy&&!e.workScheduler.planningContinuation&&r.choice==='Pending');
    assert.equal(resumed,0);
    const held=p.ctx.pendingQuery,before=p.actions.length;
    for(let i=0;i<140;i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert.equal(p.actions.length,before,'no overlapping native query');
    assert(st.busy&&!e.workScheduler.planningContinuation&&p.ctx.pendingQuery===held);
    assert(e.engineCoordinator.observationTick('heatmap')>=p.dt.ticksElapsed-128);
    assert(e.engineCoordinator.observationTick('guests')>=p.dt.ticksElapsed-128);
    assert(e.engineCoordinator.observationTick('throughput')>=p.dt.ticksElapsed-128);
    held();
    assert(!st.busy);
    for(let i=0;i<8&&!resumed;i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert.equal(resumed,1);
    assert.deepEqual(p.park.research.priorities,['shop']);
    assert.equal(p.actions.filter(a=>a[0]==='execute'&&a[1]==='parksetresearchfunding').length,1);
    assert(r.events.some(x=>x.includes('SERVICE INTERLUDE'))&&r.events.some(x=>x.includes('SERVICE RESUME')));
    assert.equal(e.roundMonitor.latestRound(),r);
    assert.equal(st.cycles,r.id);
});
check('v0330 stop with a parked foreground proposal invalidates the query and never resumes stale work',()=>{
    const {p,e,st,r,item}=orchestrationFixture(true);
    p.park.research.uninventedItems.push(item(30,3));
    for(let i=0;i<8&&!p.ctx.pendingQuery;i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert(st.busy&&p.ctx.pendingQuery&&!e.workScheduler.planningContinuation);
    const held=p.ctx.pendingQuery;e.lifecycle.stop('Stopped by player');
    assert(!st.running);held();
    assert(!st.busy&&!e.workScheduler.planningContinuation);
    assert(!p.actions.some(a=>a[0]==='execute'));
    assert(r.events.some(x=>x.includes('SERVICE CANCEL')));
    ++p.dt.ticksElapsed;e.centralEngine.tick();assert(!r.events.some(x=>x.includes('SERVICE RESUME')));
});
check('v0330 ride price and entrance fee can both be updated without abandoning current read-only search',()=>{
    const {p,e,st,r}=orchestrationFixture();
    // Make pricing newly relevant after the construction round has begun.
    st.research=false;st.ridePrices=st.entryPrices=true;p.flags.unlockAllPrices=true;
    p.park.guestInitialCash=500;p.park.totalRideValueForMoney=900;
    const ride=p.map.getRide(12);Object.assign(ride,{value:100,price:[0,0],excitement:400,intensity:300,nausea:150,flags:0,buildDate:0});
    // Native ride flags must mark real tested ratings. Set flags to the same
    // native tested bit used by existing quality fixtures.
    ride.flags=1<<1;
    for(let i=0;i<150&&!(p.actions.some(a=>a[0]==='execute'&&a[1]==='parksetentrancefee')&&p.actions.some(a=>a[0]==='execute'&&a[1]==='ridesetprice'));i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='parksetentrancefee'),r.events.join(' | '));
    assert(r.events.some(x=>x.includes('SERVICE INTERLUDE')&&x.includes('Park entry')));
    assert(p.park.entranceFee>0);
    assert(p.actions.some(a=>a[0]==='execute'&&a[1]==='ridesetprice')&&ride.price[0]>0,r.events.join(' | '));
});
check('v0330 acquisition stays dormant in no-sale scenario, separates rights and land and reactivates on real offers',()=>{
    const p=sandbox(testBuild,{size:16,park:{cash:800000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    p.plugin.main();st.running=true;st.landExpansion=true;
    const item={kind:e.inventory.catalogKind(21),object:0,score:100,priority:3},root={x:4,y:6,z:16},profile=e.config.accessProfile(2,200,0,p.map.size),s=e.parkAnalysis.analyse();
    assert(!e.acquisitionAvailability.summary().known&&!e.acquisitionAvailability.allowed());
    for(let i=0;i<20;i++)e.spaceAtlas.pumpSpaceAtlas(16);
    assert(e.acquisitionAvailability.summary().known);
    assert(!e.acquisitionAvailability.allowed());assert(!e.landSearchState.enqueue([item],[root],profile,200000,s,true));
    const old=p.map.getTile,land={type:'surface',baseZ:16,clearanceZ:16,slope:0,waterHeight:0,ownership:8,hasOwnership:false,hasConstructionRights:false},rights={...land,ownership:4};
    p.map.getTile=(x,y)=>x===12&&y===12?{elements:[land]}:x===13&&y===12?{elements:[rights]}:old(x,y);
    e.spaceAtlas.atlasObserve({x:12,y:12},[land]);assert(e.acquisitionAvailability.available(0)&&!e.acquisitionAvailability.available(1));
    e.spaceAtlas.atlasObserve({x:13,y:12},[rights]);assert(e.acquisitionAvailability.available(1));
    assert(e.landSearchState.enqueue([item],[root],profile,200000,s,true));assert(e.landSearchState.backgroundPending());
    land.ownership=2;land.hasOwnership=true;land.hasConstructionRights=true;e.acquisitionAvailability.purchaseObserved({x:12,y:12});
    assert(!e.acquisitionAvailability.available(0)&&e.acquisitionAvailability.available(1));
    rights.ownership=1;rights.hasConstructionRights=true;e.acquisitionAvailability.purchaseObserved({x:13,y:12});
    assert(!e.acquisitionAvailability.allowed()&&!e.landSearchState.backgroundPending());
    land.ownership=8;land.hasOwnership=false;land.hasConstructionRights=false;e.acquisitionAvailability.purchaseObserved({x:12,y:12});
    assert(e.acquisitionAvailability.available(0));assert.equal(p.actions.length,0);
    e.lifecycle.resetPark();assert(!e.acquisitionAvailability.summary().known&&!e.acquisitionAvailability.allowed());
});
check('v0330 a real completed local build stays ready after routine management and revalidates geometry before consumption',()=>{
    const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    p.park.research.stage='finished_all';p.park.research.inventedItems=[{type:'ride',rideType:21,object:0,category:'gentle'}];
    p.plugin.main();p.api.restorePark();st.profile=2;st.dry=true;
    const plan=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse(),null);assert(plan&&plan.construction);
    st.dry=false;st.running=true;st.staffing=st.finance=st.marketing=st.research=st.parkControl=false;
    st.ridePrices=st.shopPrices=st.entryPrices=false;st.selfReview=st.pathCleanup=st.incidentRecoveryEnabled=false;
    e.engineCoordinator.publishBuild(plan);st.placementPass+=9;
    e.engineCoordinator.dispatched('pricing');
    assert(e.engineCoordinator.readyBuild(e.parkAnalysis.analyse()));
    const selected=e.decision.decide(e.parkAnalysis.analyse(),false,()=>assert.fail('never rank again'));
    assert(selected&&selected.construction&&selected.key===plan.key);
    assert(!e.workScheduler.planningContinuation);
    for(const t of plan.site.footprint)p.setTile(t.x,t.y,[{type:'large_scenery',baseZ:0,clearanceZ:240,isGhost:false}]);
    assert.equal(e.engineCoordinator.readyBuild(e.parkAnalysis.analyse()),null);
    assert.equal(p.actions.length,0);
});
check('v0330 checkpoint does not rotate away an actual continuing search just because the review timer passed',()=>{
    const {p,e,st,r}=orchestrationFixture();
    st.research=false;
    const q=e.workScheduler.planningContinuation,orig=q.fn;let resumed=0;
    q.fn=()=>{resumed++;orig();};
    p.dt.ticksElapsed+=1201;e.centralEngine.tick();
    assert(r.events.some(x=>x.includes('PLANNING CHECKPOINT')),r.events.join(' | '));
    assert(!r.events.some(x=>x.includes('PLANNING DEFERRED')));
    assert(resumed||e.workScheduler.planningContinuation===q);
});

check('v0330 newly researched basic stall gets its own concrete native-query lane during an ongoing ride search',()=>{
    const {p,e,st,r,item}=orchestrationFixture(true);
    st.research=false;
    const drink=item(30,3);p.park.research.inventedItems.push(drink);
    st.anchorCache['4,6:16']={x:4,y:6,z:16};
    const proposed=e.basicFacilityPlanner.plan(e.parkAnalysis.analyse());
    assert(proposed&&proposed.kind.type===30&&proposed.basicFacility&&proposed.site.paths.length===0);
    assert(!p.actions.length);
    for(let i=0;i<8&&!p.ctx.pendingQuery;i++){++p.dt.ticksElapsed;e.centralEngine.tick();}
    assert(p.actions.some(a=>a[0]==='query'&&a[1]==='ridecreate'&&a[2].rideType===30),r.events.join(' | '));
    assert(st.busy&&!e.workScheduler.planningContinuation);
    assert(r.events.some(x=>x.includes('SERVICE INTERLUDE')&&x.includes('Drink stall')));
    assert(!p.actions.some(a=>a[0]==='execute'));
    // Abort the mock native transaction cleanly: no overlapping construction,
    // no stale foreground resume, no claim of native geometry placement.
    const held=p.ctx.pendingQuery;e.lifecycle.stop('Stopped by player');held();
    assert(!st.running&&!e.workScheduler.planningContinuation);
});
// v0.33.1: native support-height calculation and pre-investment guards.
function heightFixture(){
    const p=sandbox(testBuild,{size:35,park:{cash:800000,bankLoan:0}}),e=p.env.__testEngines,st=e.parkState.state;
    const ground={type:'surface',baseZ:240,clearanceZ:240,slope:0,waterHeight:0,hasOwnership:true,hasConstructionRights:true};
    const root={x:6,y:6,z:400},pt={x:6,y:7},old=p.map.getTile;
    const path={type:'footpath',baseZ:400,clearanceZ:432,edges:5,isQueue:false,isGhost:false,slopeDirection:null,object:0,surfaceObject:0,railingsObject:0};
    p.map.getTile=(x,y)=>x===6&&y===7?{elements:[ground]}:x===6&&y===6?{elements:[{...ground,baseZ:400},path]}:old(x,y);
    p.park.research.inventedItems=[{type:'ride',rideType:35,category:'shop',object:0}];p.park.research.stage='finished_all';
    p.plugin.main();st.running=true;st.profile=2;st.landExpansion=true;st.pathCleanup=false;
    const kind=e.inventory.catalogKind(35),item={kind,object:0,priority:7,score:300},site={origin:pt,dir:3,footprint:[pt],anchor:root,paths:[],face:root,faceDir:1};
    return {p,e,st,ground,root,pt,path,kind,item,site};
}
check('v0331 Pokey kiosk ground 240 request 400 is rejected before planning; lower aligned height or raised terrain remains legal',()=>{
    const {p,e,ground,root,pt,path,kind,item,site}=heightFixture();
    const env=e.topLevel.supportEnvelope(kind,ground,32);assert.equal(env.support,192);assert.equal(env.max,392);assert.equal(env.clearance,48);
    assert(!e.buildVolume.shopFootFree(pt,400,kind));assert(e.buildVolume.shopFootFree(pt,384,kind));
    assert(e.buildVolume.projectSupportIssue({item,site,z:400}).includes('ground 240'));
    const a=e.pathGeometry.normal(root,400),profile=e.config.accessProfile(2,200,0,p.map.size);
    const d=e.coordinates.direction(root,pt);
    assert(!e.siteSearch.sites(kind,root,d,a,profile,root,[]).length);
    path.baseZ=384;path.clearanceZ=416;root.z=384;a.z=384;
    assert(e.siteSearch.sites(kind,root,d,a,profile,root,[]).length);
    ground.baseZ=256;assert(e.buildVolume.shopFootFree(pt,400,kind));
    assert.equal(p.actions.length,0);
});
check('v0331 all native ride categories use clearance plus local ground; lower car track and dry junior tunnel remain possible',()=>{
    const {e,ground,pt}=heightFixture(),car=e.inventory.catalogKind(11),junior=e.inventory.catalogKind(4);
    assert.equal(e.topLevel.supportEnvelope(car,ground,48).support,96);
    assert(!e.buildVolume.trackPartFree(pt,336,undefined,car));
    assert(e.buildVolume.trackPartFree(pt,272,undefined,car));
    assert(e.buildVolume.trackPartFree(pt,160,undefined,junior));
    const flat=e.inventory.catalogKind(21);
    assert(!e.buildVolume.rideFootFree(pt,528,flat));
    assert(e.buildVolume.rideFootFree(pt,240,flat));
});
check('v0331 unsupported reserved attraction emits preflight refusal with no native land or path action',()=>{
    const {p,e,st,item,site}=heightFixture(),project={item,site,z:400};
    const r=e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    e.landPurchaseExecutor.runLandPurchase({project,label:'Invalid kiosk land',steps:[],budget:200000});
    e.expansionExecutor.runExpansion({project,label:'Invalid kiosk route',route:[],budget:200000});
    assert.equal(p.actions.length,0);assert(!st.busy);
    assert(r.events.filter(x=>x.includes('HEIGHT PREFLIGHT')).length>=2,r.events.join(' | '));
});
check('v0331 native non-track support failure records unchanged local footprint without a typewide hold',()=>{
    const {p,e,st,ground,root,path,kind,item,site}=heightFixture();
    const z=384;root.z=z;path.baseZ=z;path.clearanceZ=z+32;
    const plan={kind,site,z,construction:true,action:'ridecreate',args:{rideType:35,rideObject:0,entranceObject:65535,colour1:0,colour2:0,inspectionInterval:2},key:'height:test',label:'Kiosk native refusal',budget:200000};
    const query=p.ctx.queryAction;
    p.ctx.queryAction=(action,args,cb)=>{if(action==='trackplace'){p.actions.push(['query',action,clone(args)]);cb({error:1,errorMessage:'Te hoog voor ondersteuningen!'});}else query(action,args,cb);};
    e.runtimeJobs.slicedRuntime=false;
    const r=e.roundMonitor.beginRound(e.parkAnalysis.analyse(),false);
    e.constructionExecutor.runConstruction(plan);
    assert(p.actions.some(a=>a[0]==='query'&&a[1]==='trackplace'),r.events.join(' | '));
    assert(e.spatialFailures.rememberedFlatSupport(kind,site,z),r.events.join(' | '));
    assert(!e.spatialFailures.rememberedFlatSupport(kind,site,z-16));
    assert(!st.cooldown[kind.type]||st.cooldown[kind.type]<=st.cycles);
    assert(e.buildVolume.projectSupportIssue({item,site,z}).includes('recorded native'));
    ground.baseZ+=16;assert(!e.spatialFailures.rememberedFlatSupport(kind,site,z));
    assert.equal(e.buildVolume.projectSupportIssue({item,site,z}),null);
});
check('v0331 site shortlist retains other valid local Z layers without recursively expanding the queue',()=>{
    const {e}=heightFixture(),p={x:12,y:12},q={x:13,y:12};
    const rows=[{p,z:400,id:'a',band:'above',score:40},{p,z:384,id:'b',band:'above',score:39},{p,z:352,id:'c',band:'above',score:38},{p,z:240,id:'d',band:'surface',score:30},{p,z:160,id:'e',band:'below',score:20},{p:q,z:400,id:'f',band:'above',score:34}];
    const short=e.spatialOpportunity.shortlist(rows);
    const high=short.find(x=>x.id==='a');assert(high.heightAlternatives.some(a=>a.id==='b')&&high.heightAlternatives.some(a=>a.id==='c'));
    assert(high.heightAlternatives.every(a=>!a.heightAlternatives));assert(short.some(x=>x.band==='below'));
});

// v0.34.0: actual Pokey goal, isolated visitor/value pressure and strategic land lifecycle.
check('v0340 Pokey value goal below deadline drives investment without inventing guest urgency',()=>{
 const p=sandbox(testBuild,{park:{cash:859554,bankLoan:0,value:695370,guests:1030,rating:882,suggestedGuestMaximum:3000},rides:[{id:1,type:21,classification:'ride',status:'open',stations:[{queueTime:0}]}]}),e=p.env.__testEngines,st=e.parkState.state;
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};p.dt.monthsElapsed=15;p.dt.monthProgress=30000;st.profile=2;
 let s=e.parkAnalysis.analyse(),c=e.scenario.scenarioStrategy(s);
 assert(c.valueUrgent&&c.investmentUrgent&&c.valueGap>=304630&&!c.urgent);
 assert(e.scenario.scenarioGrowthNeeded(s));assert(c.valueRemaining<1);
 assert(e.rideQuota.constructionAdvice(s,{construction:true,kind:{flat:true,cat:'gentle'},priority:1}).recommend);
 assert(e.scenario.scenarioText(s).includes('INVESTMENT NEEDED'));
 const share=e.reserves.projectShare(s);
 p.env.scenario.status='completed';assert(!e.scenario.scenarioGrowthNeeded(s));assert(e.reserves.projectShare(s)<=share);
});
check('v0340 reached value goal remains protected when measured value declines, without changing native objective',()=>{
 const p=sandbox(testBuild,{park:{value:1140000}}),e=p.env.__testEngines;
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};
 p.dt.monthsElapsed=7;p.dt.monthProgress=0;e.scenario.observeGrowth();p.dt.monthsElapsed=8;p.park.value=1046420;e.scenario.observeGrowth();
 const c=e.scenario.scenarioStrategy(e.parkAnalysis.analyse());assert(c.valueRate<0&&c.valueProjected<1000000&&c.valueUrgent);assert.equal(p.env.scenario.objective.parkValue,1000000);assert.equal(p.actions.length,0);
});
check('v0340 strategic land lane uses native researched intent with no exact layout, verifies mixed rights and reserves access',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,profile,tiles}=f;
 p.api.restorePark();
 p.map.rides.push({id:9,type:21,classification:'ride',status:'open',stations:[]});
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};p.park.value=695370;
 p.park.research.inventedItems=[{type:'ride',rideType:0,category:'rollercoaster',object:0}];e.inventory.invalidateInventory();
 const ss=e.parkAnalysis.analyse();st.snapshot=ss;
 const intents=e.districtAcquisition.candidates(p.park.research.inventedItems,ss,200000);
 assert(intents.length===1&&!intents[0].design);
 assert(!e.investmentDecision.canExplore(intents,200000));
 assert(e.landSearchState.enqueue(intents,[root],profile,200000,ss,false,true,false));finishBackground(f);
 const plan=e.landSearchState.readyPlan(ss,200000);
 assert(plan&&plan.strategicInvestment&&plan.strategicAccess&&!plan.project,st.trace.join(' | '));
 assert(plan.steps.some(t=>t.setting===0)&&plan.steps.some(t=>t.setting===1));
 assert.equal(e.landPurchasePlanner.validateCandidate(plan,ss,200000),'ok');assert.equal(p.actions.length,0);
 const compare=e.investmentDecision.readyChoice(ss,200000,true);assert(compare&&compare.strategicInvestment);
 p.ctx.queryAction=(act,args,cb)=>{assert.equal(act,'landbuyrights');p.actions.push(['query',act,args]);cb({error:0,cost:args.setting===0?500:100});};
 p.ctx.executeAction=(act,args,cb)=>{
  assert.equal(act,'landbuyrights');p.actions.push(['execute',act,args]);
  const g=tiles.get(args.x1/32+','+args.y1/32)[0];g.hasConstructionRights=true;g.hasOwnership=args.setting===0;g.ownership=g.hasOwnership?2:1;
  const cost=args.setting===0?500:100;p.park.cash-=cost;cb({error:0,cost});
 };
 e.runtimeJobs.slicedRuntime=false;e.landPurchaseExecutor.runLandPurchase(plan);
 assert.equal(p.actions.filter(a=>a[0]==='execute').length,plan.steps.length,st.decision);
 assert(e.districtAcquisition.hasPending()&&st.areaPlan.pendingAccess);
 assert(st.acquisitionJournal.events.some(x=>x.status==='purchased'));assert(p.parkStorage['autonomousParkAI.v15'].acquisitionJournal.events.some(x=>x.status==='purchased'));
 assert(!e.districtAcquisition.want(e.parkAnalysis.analyse()));
 const next=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());
 assert(next&&next.landDistrict&&next.strategicInvestment&&!next.project,st.trace.slice(0,12).join(' | '));equal(next.route,plan.strategicAccess.route);
 assert(e.districtAcquisition.validate(next,false));
 // Simulate native flat/slope path placement and automatic edge connection.
 const route=next.route;let at=0;
 p.ctx.queryAction=(act,args,cb)=>{p.actions.push(['query',act,args]);cb({error:0,cost:0});};
 p.ctx.executeAction=(act,args,cb)=>{
  assert.equal(act,'footpathplace');const t=route[at++],es=tiles.get(t.p.x+','+t.p.y),prev=tiles.get(t.prev.x+','+t.prev.y).find(x=>x.type==='footpath'&&e.entranceSeed.edgeHeight(x,t.d)===t.inZ);
  assert(prev);prev.edges|=1<<t.d;
  es.push({type:'footpath',baseZ:t.z,clearanceZ:t.z+(t.sd===null?32:48),edges:1<<e.coordinates.rev(t.d),isGhost:false,isQueue:false,isSloped:t.sd!==null,slopeDirection:t.sd,object:0,surfaceObject:0,railingsObject:0});
  p.actions.push(['execute',act,args]);cb({error:0,cost:0});
 };
 e.expansionExecutor.runExpansion(next);
 assert.equal(at,route.length,st.decision);
 assert(st.areaPlan.strategicInvestment&&e.districtStrategy.activeArea(),st.decision);
 assert(st.acquisitionJournal.events.some(x=>x.status==='district connected'));
 // v0.36: real native-mock purchase/access sequence must retain the exact
 // attraction intent, including through the existing per-park save schema.
 const saved=clone(st.areaPlan);equal(saved.intent,next.intent);assert(saved.rideReserve===next.rideReserve);
 assert(saved.minimumRoom===next.minimumRoom);
 equal(p.parkStorage['autonomousParkAI.v15'].areaPlan.intent,next.intent);
 st.areaPlan={};st.storageLoaded=false;p.api.restorePark();equal(st.areaPlan.intent,next.intent);
 const spot=st.areaPlan.plots[0],z=st.areaPlan.z,site={origin:spot,anchor:st.areaPlan.p,footprint:[spot],paths:[]};
 const coaster=e.inventory.catalogKind(next.intent.type),flat=e.inventory.catalogKind(21),other=e.inventory.catalogKind(15);
 assert(e.districtStrategy.conflict(flat,site,z,0),'unrelated flat consumes paid coaster volume');
 assert(!e.districtStrategy.conflict(flat,site,z+96,0),'separate height remains available');
 assert(!e.districtStrategy.conflict(coaster,site,z,next.intent.object));
 assert(!e.districtStrategy.destination(st.areaPlan,flat,site,z,0),'unrelated ride must not mark the district complete');
 assert(e.districtStrategy.destination(st.areaPlan,coaster,site,z,next.intent.object));
 assert(!e.districtStrategy.conflict(other,site,z,0),'an actual alternative coaster can compete');
 const money={...ss,cash:next.rideReserve+10000,noMoney:false};
 const available=e.expansionProject.available(money);
 money.cash+=Math.max(0,next.rideReserve+500-available);
 assert(e.districtStrategy.reserveConflict(flat,10000000,money,200000,1));
 assert(!e.districtStrategy.reserveConflict(flat,10000000,money,200000,7),'urgent services retained');
 equal(st.areaPlan.intent,next.intent);
 assert(!e.districtAcquisition.want(e.parkAnalysis.analyse()));
});
check('v0340 strategic search remains dormant without offers or growth evidence and raw standalone proposals stay prohibited',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,profile,snapshot}=f;
 st.spaceMisses=st.noSiteRounds=st.rideDryRounds=0;p.env.scenario.objective={type:'none'};
 assert(!e.districtAcquisition.want(snapshot));assert.equal(e.districtAcquisition.candidates(p.park.research.inventedItems,snapshot,200000).length,0);
 st.landExpansion=false;assert(!e.districtAcquisition.want(snapshot));
});

check('v0340 construction planner independently starts a strategic land job before any ready coaster design',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,profile}=f;
 p.map.rides.push({id:9,type:21,classification:'ride',status:'open',stations:[]});
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};p.park.value=695370;
 p.park.research.inventedItems=[{type:'ride',rideType:0,category:'rollercoaster',object:0}];e.inventory.invalidateInventory();
 const ss=e.parkAnalysis.analyse();st.snapshot=ss;
 let complete=false;const result=e.constructionPlanner.constructionPlan(ss,()=>complete=true);
 if(result!==e.workScheduler.PLAN_PENDING)complete=true;
 for(let i=0;i<3000&&!e.landSearchState.backgroundPending()&&!complete&&e.workScheduler.planningContinuation;i++){
   const q=e.workScheduler.planningContinuation;e.workScheduler.planningContinuation=null;p.dt.ticksElapsed++;q.fn();
 }
 assert(e.landSearchState.backgroundPending(),st.trace.slice(0,12).join(' | '));
 assert(e.landSearchState.status().includes('strategic district'));
 assert.equal(p.actions.length,0);
});
// v0.35.0 mechanics knowledge: native 0.5.8 numeric rules and read-only integration.
check('v0350 verified bonus facts, live descriptor override, age and duplication math',()=>{
 const p=sandbox(testBuild),m=p.env.__testEngines.gameMechanics;
 assert.equal(Object.keys(m.data).length,91);
 assert.equal(m.bonus(4),60);assert.equal(m.bonus(52),105);assert.equal(m.bonus(33),45);assert.equal(m.bonus(30),15);
 assert.equal(m.bonus(4,{bonusValue:71}),71);assert.equal(m.bonus(999),null);
 const rv=[800,600,300],base=40+19+2;
 assert.equal(m.valueAt(52,rv,0,false),base+30);
 assert.equal(m.valueAt(52,rv,4,false),base+30);
 assert.equal(m.valueAt(52,rv,5,false),base+10);
 assert.equal(m.valueAt(52,rv,13,false),base);
 assert.equal(m.valueAt(52,rv,40,false),Math.floor(base*.75));
 assert.equal(m.valueAt(52,rv,5,true),base+10-Math.floor((base+10)/4));
 assert.equal(m.valueAt(999,rv,0,false),null);
 assert.equal(m.valueAt(4,[NaN,600,300],0,false),null);
 assert.equal(p.actions.length,0);
});
check('v0350 operational base cap excludes closed crashed broken and testing rides; native cap wins',()=>{
 const p=sandbox(testBuild,{park:{suggestedGuestMaximum:300,guests:310},rides:[
 {id:1,type:4,status:'open',classification:'ride',flags:2,bonusValue:70},
 {id:2,type:30,status:'open',classification:'stall',flags:0},
 {id:3,type:52,status:'closed',classification:'ride'},
 {id:4,type:15,status:'open',classification:'ride',flags:1024},
 {id:5,type:33,status:'open',classification:'ride',flags:128},
 {id:6,type:51,status:'testing',classification:'ride'}]}),m=p.env.__testEngines.gameMechanics;
 const x=m.snapshot();assert.equal(x.baseCap,85);assert.equal(x.rows.length,2);
 assert.equal(m.capacity().cap,300);assert.equal(m.capacity().source,'native');assert(m.capacity().pressure>1);
 p.park.suggestedGuestMaximum=350;assert.equal(m.capacity().cap,350);
 p.map.rides[0].status='closed';p.dt.ticksElapsed+=129;assert.equal(m.snapshot().baseCap,15);
 delete p.park.suggestedGuestMaximum;assert.equal(m.capacity().cap,15);assert.equal(m.capacity().source,'descriptor estimate');assert.equal(m.capacity().pressure,0);
 assert.equal(p.actions.length,0);
});
check('v0350 difficult generation knowledge changes marginal type and research preferences without a build veto',()=>{
 const p=sandbox(testBuild,{flags:{difficultGuestGeneration:true},park:{guests:1040,suggestedGuestMaximum:1000},
 rides:Array.from({length:10},(_,i)=>({id:i,type:51,status:'open',classification:'ride',flags:2}))}),e=p.env.__testEngines,m=e.gameMechanics;
 const k=e.inventory.catalogKind(4),flat=e.inventory.catalogKind(33);
 assert(m.capacity().baseSaturated);assert.equal(m.candidateCapacity(k),0);assert.equal(m.candidateCapacity(flat),0);
 assert(m.typeBias(k)>m.typeBias(flat));
 assert(m.researchBias({type:'ride',rideType:4},p.api.analyse())>m.researchBias({type:'ride',rideType:33},p.api.analyse()));
 const research=e.researchIntelligence.ranks(['gentle','rollercoaster'],[{type:'ride',rideType:4,category:'rollercoaster',object:0},{type:'ride',rideType:33,category:'gentle',object:1}],p.api.analyse());
 assert(research.every(r=>r.reason.includes('game mechanics')));
 p.flags.difficultGuestGeneration=false;p.dt.ticksElapsed+=129;
 assert.equal(m.candidateCapacity(k),60);assert.equal(m.candidateCapacity(flat),45);
 assert.equal(p.actions.length,0);
});
check('v0350 separate natural guest-cap pressure from park value and maintain scenario objectives',()=>{
 const p=sandbox(testBuild,{park:{suggestedGuestMaximum:500,guests:490,value:100000}}),e=p.env.__testEngines;
 p.env.scenario.objective={type:'guestsBy',guests:900,year:2};let c=e.scenario.scenarioStrategy(p.api.analyse());
 assert(c.capacityUrgent&&!c.valueUrgent);assert(e.scenario.scenarioText(p.api.analyse()).includes('natural guest capacity'));
 p.env.scenario.objective={type:'parkValueBy',parkValue:200000,year:2};c=e.scenario.scenarioStrategy(p.api.analyse());
 assert(c.valueUrgent&&!c.capacityUrgent);assert.equal(p.env.scenario.objective.parkValue,200000);assert.equal(p.actions.length,0);
});
check('v0350 calibrated native age loss protects reached park value before end date',()=>{
 const p=sandbox(testBuild,{park:{value:1050000},rides:[{id:1,type:52,status:'open',flags:2,classification:'ride',buildDate:10,excitement:800,intensity:600,nausea:300,value:91}]}),e=p.env.__testEngines,m=e.gameMechanics;
 p.dt.monthsElapsed=14;p.dt.monthProgress=0;p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};
 const loss=m.futureLoss(2);assert.equal(loss.loss,84000);assert.equal(loss.known,1);
 let c=e.scenario.scenarioStrategy(p.api.analyse());assert(c.valueUrgent&&c.valueProjected<1000000&&c.ageRisk.loss===84000);assert(!c.urgent);
 p.map.rides[0].value=300;p.dt.ticksElapsed+=129;assert.equal(m.futureLoss(2).loss,0);assert.equal(m.snapshot().inconsistent,1);
 p.map.rides[0].value=91;p.env.cheats={disableRideValueAging:true};p.dt.ticksElapsed+=129;
 assert.equal(m.futureLoss(2).loss,0);assert.equal(p.env.cheats.disableRideValueAging,true);assert.equal(p.actions.length,0);
});
check('v0350 project valuation uses reference and native learned rating evidence, not invented unknowns or closed rides',()=>{
 const p=sandbox(testBuild,{park:{value:1000000},rides:[]}),e=p.env.__testEngines,m=e.gameMechanics,k=e.inventory.catalogKind(52),d=layout([1,4,5,6,7,8,7,5]);
 assert.equal(m.projectBenefit(k,d,50000,2),null);d.referenceRatings=[750,600,350];
 let b=m.projectBenefit(k,d,50000,2);assert(b&&b.source==='reference'&&b.gain>0);
 assert(e.globalMemory.record(k.type,d,[850,700,400],{source:'player'}));
 b=m.projectBenefit(k,d,50000,2);assert(b&&b.source==='measured layout estimate');
 d.referenceRatings=[250,1300,900];p.api.state.globalLearning=false;assert.equal(m.projectBenefit(k,d,50000,2),null);
 assert.equal(p.actions.length,0);
});
check('v0350 duplicate investment accounts for lost value of the existing ride, economically comparable projects stay eligible',()=>{
 const p=sandbox(testBuild,{park:{value:200000},rides:[{id:1,type:4,status:'open',classification:'ride',flags:2,age:1,excitement:600,intensity:400,nausea:200,value:72,profit:400,totalCustomers:50}]});
 const e=p.env.__testEngines,m=e.gameMechanics,k=e.inventory.catalogKind(4),d={referenceRatings:[600,400,200]};
 // set the exact verified live value from native rule arithmetic
 p.map.rides[0].value=m.valueAt(4,[600,400,200],1,false);
 const b=m.projectBenefit(k,d,10000,2);assert(b&&b.duplicateLoss>0&&b.gain>0);
 const old=p.map.rides[0].value;
 p.map.rides[0].status='closed';p.dt.ticksElapsed+=129;const next=m.projectBenefit(k,d,10000,2);
 assert(next&&next.duplicateLoss===0&&next.gain>b.gain);assert.equal(p.map.rides[0].value,old);assert.equal(p.actions.length,0);
});
check('v0350 observed intensity interval and happiness inform coaster design and prices; unknown data remains neutral',()=>{
 const p=sandbox(testBuild,{park:{suggestedGuestMaximum:500,guests:440}}),e=p.env.__testEngines,m=e.gameMechanics,gs=p.map.getAllEntities('guest');
 for(let i=0;i<24;i++)gs.push({minIntensity:2,maxIntensity:4,happiness:100,cash:15,isInPark:true});
 const survey=e.guestStatistics.survey();assert.equal(survey.preferences.length,24);
 assert.equal(m.preferenceFit([600,450,200],survey).fit,1);assert.equal(m.preferenceFit([800,650,300],survey).fit,0);
 assert.equal(m.preferenceFit([800,650,300],{preferences:[]}),null);
 const k=e.inventory.catalogKind(4);assert(m.designBias(k,{referenceRatings:[600,450,200]})>m.designBias(k,{referenceRatings:[800,650,300]}));
 const r={excitement:800,intensity:650,nausea:200};assert(m.priceAdvice(r,{n:24,low:24},100,0).factor<1);
 assert.equal(m.priceAdvice(r,{n:0,low:0},100,10).factor,1);
 p.api.state.guestStatistics=false;assert.equal(m.priceAdvice(r,{n:24,low:24},100,0).factor,1);
 assert.equal(p.actions.length,0);
});
check('v0350 fair rainy umbrella pricing never drains initial guest cash',()=>{
 const p=sandbox(testBuild,{park:{guestInitialCash:1000}}),e=p.env.__testEngines;
 p.api.state.profile=2;
 const r={id:1,name:'Umbrella',type:35,status:'open',classification:'stall',price:[20],object:{shopItem:4}};
 const q=e.pricing.priceDesired(r,0,p.api.analyse(),{bad:{},good:{},shopBad:{},n:0,low:0},{rain:true,temp:10});
 assert(q&&q.args.price<=Math.floor(35*1.3)&&q.args.price>=21&&q.reason.includes('fair precipitation'));
 assert.equal(p.actions.length,0);
});
check('v0350 new learning information is visible after existing intelligence pages and read only',()=>{
 const p=sandbox(testBuild,{park:{suggestedGuestMaximum:700,guests:650,guestGenerationProbability:320}}),e=p.env.__testEngines;
 e.knowledgeWindow.openIntelligence();const w=p.windows[0];
 for(let i=0;i<7;i++)w.findWidget('knowledgeNext').onClick();
 const list=w.findWidget('knowledgeList').items.flat().join(' ');assert(list.includes('Game Mechanics Intelligence'));assert(list.includes('700'));assert.equal(p.actions.length,0);
});


// v0.35.1: failure halfway through an actual native-query/execute corridor.
function interruptedAccessFixture(){
 const f=networkFixture('bridge',36),{p,e,st,snap,ready,built,rootEdges,request}=f;
 p.api.restorePark();request();assert(ready());const plan=e.networkExpansion.readyPlan(snap,200000,true);assert(plan&&plan.route.length>10);
 const original=plan.route.slice(),calls=[];let price=100,failAt=-1;
 p.ctx.queryAction=(act,args,cb)=>{
  assert.equal(act,'footpathplace');const i=original.findIndex(t=>t.p.x===args.x/32&&t.p.y===args.y/32&&t.z===args.z);
  calls.push(['q',i]);if(i===failAt){cb({error:1,errorMessage:'mock geometry changed'});return;}cb({error:0,cost:price});
 };
 p.ctx.executeAction=(act,args,cb)=>{
  assert.equal(act,'footpathplace');const i=original.findIndex(t=>t.p.x===args.x/32&&t.p.y===args.y/32&&t.z===args.z);assert(i>=0);const t=original[i];
  calls.push(['e',i]);const prev=built.get(t.prev.x+','+t.prev.y);
  if(prev)prev.edges|=1<<t.d;else rootEdges[t.prev.x]=(t.prev.x===9?1:5)|(1<<t.d);
  built.set(t.p.x+','+t.p.y,{type:'footpath',baseZ:t.z,clearanceZ:t.z+(t.sd===null?32:48),edges:1<<e.coordinates.rev(t.d),isGhost:false,isQueue:false,isSloped:t.sd!==null,slopeDirection:t.sd,object:args.object,surfaceObject:args.object,railingsObject:args.railingsObject});
  p.park.cash-=price;cb({error:0,cost:price});
 };
 e.runtimeJobs.slicedRuntime=false;return {...f,plan,original,calls,setPrice:v=>price=v,setFail:v=>failAt=v};
}
check('v0351 budget interruption preserves exact coaster or ride and all verified path tiles on disk; resumes suffix only',()=>{
 const {p,e,st,plan,original,calls,built,setPrice}=interruptedAccessFixture();
 plan.budget=10*620;setPrice(620);e.expansionExecutor.runExpansion(plan);
 const ep=st.expansionProject;assert(ep&&ep.committed&&ep.phase==='waiting',st.decision);assert.equal(ep.route.length,10);assert.equal(ep.accessPlan.route.length,original.length-10);assert.equal(built.size,10);
 assert.equal(st.expansionProject.item.kind.type,plan.project.item.kind.type);assert(st.decision.includes('Budget reserve'));
 assert(p.parkStorage['autonomousParkAI.v15'].expansionProject);equal(p.parkStorage['autonomousParkAI.v15'].expansionProject.accessPlan.route,original.slice(10));
 assert(!e.districtAcquisition.want(e.parkAnalysis.analyse()));assert.equal(e.networkExpansion.readyPlan(e.parkAnalysis.analyse(),200000,false),null);
 // Re-read persisted project as after a fresh load, on the same simulated map.
 st.expansionProject=null;st.storageLoaded=false;p.api.restorePark();assert(st.expansionProject&&st.expansionProject.phase==='waiting');
 p.dt.ticksElapsed+=128;const next=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());assert(next&&next.expansion&&next.project,st.trace.join(' | '));equal(next.route,original.slice(10));
 e.expansionExecutor.runExpansion(next);assert.equal(built.size,original.length);assert.equal(st.expansionProject.phase,'ride');assert.equal(st.expansionProject.route.length,original.length);assert(!st.expansionProject.accessPlan);
 const executed=calls.filter(c=>c[0]==='e').map(c=>c[1]);equal(executed,original.map((_,i)=>i));
 const follow=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());assert(follow&&follow.construction&&follow.expansionProject===st.expansionProject,st.trace.join(' | '));
});
check('v0351 rejected path keeps original attraction for route repair; no unrelated land proposal',()=>{
 const {p,e,st,plan,original,built,setFail}=interruptedAccessFixture();setFail(3);e.expansionExecutor.runExpansion(plan);
 const ep=st.expansionProject;assert(ep&&ep.repair&&ep.phase==='route repair');assert.equal(built.size,3);assert.equal(ep.route.length,3);assert(!ep.accessPlan);assert(!e.districtAcquisition.want(e.parkAnalysis.analyse()));
 assert.equal(e.expansionProject.pending(ep,e.parkAnalysis.analyse(),200000),null);assert(e.networkExpansion.status().includes('Replanning committed access'));
 assert(!e.investmentDecision.canExplore([ep.item],200000));
 // A deliberate cancellation has an explicit reason and releases only AI paths.
 e.expansionProject.release(ep,'test unusable geometry');assert(!st.expansionProject);assert(st.acquisitionJournal.events.some(x=>x.status==='cancelled'&&x.detail.includes('test unusable geometry')));
});
check('v0351 elevated path estimate responds to height and measured native cost without fake action',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,t={p:{x:10,y:10},z:16,sd:null};const low=e.expansionProject.estimate(t),high={...t,z:160};assert(e.expansionProject.estimate(high)>low);
 e.expansionProject.observe(high,1800);assert(e.expansionProject.estimate(high)>=1800);assert.equal(e.expansionProject.estimate(t),low);assert.equal(p.actions.length,0);
});

check('v0351 repair search keeps exact reserved destination and finds a different legal approach where possible',()=>{
 const {p,e,st,plan,original,built,setFail}=interruptedAccessFixture();setFail(3);e.expansionExecutor.runExpansion(plan);const ep=st.expansionProject;assert(ep&&ep.repair);
 const originalTile=p.map.getTile,blocked=original[3];
 p.map.getTile=(x,y)=>{const a=originalTile(x,y),g=a.elements[0];if(x>=blocked.p.x-3&&x<=blocked.p.x+4&&y>=3&&y<=9){g.hasOwnership=true;g.hasConstructionRights=true;}
  if(x===blocked.p.x&&y===blocked.p.y)a.elements.push({type:'track',baseZ:16,clearanceZ:256,isGhost:false});return a;};
 e.expansionProject.pending(ep,e.parkAnalysis.analyse(),200000);let next=null;
 for(let i=0;i<12000&&st.expansionProject&&!next;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);if(e.networkExpansion.status().includes('Ready:'))next=e.expansionProject.pending(ep,e.parkAnalysis.analyse(),200000);}
 assert(next&&next.expansion&&next.project===ep,e.networkExpansion.status()+' | '+JSON.stringify(st.acquisitionJournal));
 equal(next.route.at(-1).p,ep.site.anchor);assert.equal(next.route.at(-1).z,ep.z);assert(!next.route.some(t=>t.p.x===blocked.p.x&&t.p.y===blocked.p.y&&t.z===blocked.z));assert(!next.landPurchase);
});

check('v0351 interrupted mixed acquisition retains exact project and re-quotes only unacquired parcels',()=>{
 const {p,e,st,tiles,snapshot,request}=unifiedSaleFixture();p.api.restorePark();request();let plan=null;
 for(let i=0;i<10000&&!plan;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);if(e.networkExpansion.status().includes('Ready:'))plan=e.networkExpansion.readyPlan(snapshot,200000,false);}
 assert(plan&&plan.steps.length>2, e.networkExpansion.status());const original=plan.steps.slice();let acquired=[],fail=true;
 p.ctx.queryAction=(act,args,cb)=>{assert.equal(act,'landbuyrights');cb({error:0,cost:args.setting===0?500:100});};
 p.ctx.executeAction=(act,args,cb)=>{assert.equal(act,'landbuyrights');if(fail&&acquired.length===1){cb({error:1,errorMessage:'mock interruption'});return;}const id=args.x1/32+','+args.y1/32,g=tiles.get(id)[0];g.hasConstructionRights=true;g.hasOwnership=args.setting===0;g.ownership=g.hasOwnership?2:1;acquired.push(id+':'+args.setting);const cost=args.setting===0?500:100;p.park.cash-=cost;cb({error:0,cost});};
 e.runtimeJobs.slicedRuntime=false;e.landPurchaseExecutor.runLandPurchase(plan);assert.equal(acquired.length,1);assert(st.expansionProject&&st.expansionProject.landPlan);assert.equal(st.expansionProject.landPlan.steps.length,original.length-1);
 p.dt.ticksElapsed=st.landRetryUntil+1;fail=false;const next=e.constructionPlanner.constructionPlan(e.parkAnalysis.analyse());assert(next&&next.landPurchase&&next.project===st.expansionProject,st.trace.join(' | '));equal(next.steps,original.slice(1));e.landPurchaseExecutor.runLandPurchase(next);
 assert.equal(acquired.length,original.length);assert.equal(new Set(acquired).size,original.length);assert(st.expansionProject&&st.expansionProject.accessPlan&&!st.expansionProject.landPlan);
});

check('v0351 lost upstream entrance connection invalidates a persisted corridor prefix before spending',()=>{
 const {p,e,st,plan,gone,built,calls}=interruptedAccessFixture();plan.budget=1000;e.expansionExecutor.runExpansion(plan);assert.equal(built.size,10);const ep=st.expansionProject;assert(ep&&ep.rootProof);
 gone[5]=true;p.dt.ticksElapsed+=128;const n=calls.length;assert.equal(e.expansionProject.pending(ep,e.parkAnalysis.analyse(),200000),null);assert(ep.repair&&!ep.accessPlan);assert.equal(calls.length,n);assert(st.expansionProject===ep);
});

// v0.36.0: Pokey regression: seven AI openings, no coaster; real target selection.
check('v0360 opening deficit and park-value deadline increase coaster investment without banning flats or research styles',()=>{
 const p=sandbox(testBuild,{park:{cash:400480,value:440000}}),e=p.env.__testEngines,st=e.parkState.state;
 st.profile=2;st.scenarioAware=true;p.dt.monthsElapsed=14;p.dt.monthProgress=50000;
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};
 st.coasterSlots.opened=[0,0,1,2,4,6,8].map((month,i)=>({key:'pokey:'+i,month,coaster:false}));
 const ss=e.parkAnalysis.analyse(),c=e.inventory.catalogKind(95),flat=e.inventory.catalogKind(47);
 assert(e.coasterMix.advice(ss).due);
 assert(e.districtStrategy.focusBonus(c,ss)>e.districtStrategy.focusBonus(flat,ss));
 const item={kind:flat,object:0,score:100,priority:1};
 const local={kind:flat,construction:true,decisionItem:item,estimatedCost:8000,site:{origin:{x:4,y:5},paths:[]},z:16,label:'alternative'};
 assert(e.investmentDecision.evaluate(local,200000,ss),'flat remains eligible');
 const exact={construction:true,kind:c,decisionItem:{kind:c,object:0,score:150,priority:4},estimatedCost:55000,site:{origin:{x:9,y:9},paths:[]},z:16,label:'concrete coaster'};
 const speculative={landPurchase:true,strategicInvestment:true,decisionItem:{kind:c,object:0,score:900,priority:7},steps:[{setting:0,p:{x:12,y:12}}],buildCost:55000,label:'speculative district'};
 p.park.landPrice=200;
 assert.equal(e.investmentDecision.choose([speculative,exact],200000,ss,true),exact);
 assert.equal(e.investmentDecision.choose([speculative],200000,ss,false),speculative,'without concrete solution land remains possible');
 assert.equal(p.actions.length,0);
});
check('v0360 concrete coaster search gets actual roots before generic district; earlier strategic work is resumable',()=>{
 const f=liveDistrictFixture(),{p,e,st,root,profile,snapshot}=f;
 const native=readyImportFixture(),coaster={kind:e.inventory.catalogKind(99),object:0,design:native.d,score:160,priority:4};
 const flat={kind:e.inventory.catalogKind(21),object:0,score:100,priority:1};
 p.park.research.inventedItems.push({type:'ride',rideType:99,object:0,category:'rollercoaster'});e.inventory.invalidateInventory();
 st.coasterSlots.opened=[0,1,2,3].map((month,i)=>({key:'open:'+i,month,coaster:false}));
 assert(e.investmentDecision.eligible(coaster,200000));
 const intent={...coaster};delete intent.design;
 assert(!e.landSearchState.enqueue([intent],[root],profile,200000,snapshot,false,true,true),'do not preempt concrete work for speculative land');
 assert(e.landSearchState.enqueue([intent],[root],profile,200000,snapshot,false,true,false));
 const interrupted=e.landSearchState.checkpoint([intent],[root],profile,false);
 assert(interrupted.strategicInvestment);
 assert(e.landSearchState.enqueue([flat,coaster],[root],profile,200000,snapshot,true));
 const exact=e.landSearchState.checkpoint([flat,coaster],[root],profile,true);
 assert(exact!==interrupted&&exact.items.every(it=>it.kind.cat==='rollercoaster'&&it.design));
 assert(!e.landSearchState.enqueue([intent],[root],profile,200000,snapshot,false,true,true));
 e.landSearchState.finish(exact);
 assert.equal(e.landSearchState.checkpoint([intent],[root],profile,false),interrupted);
 assert.equal(p.actions.length,0);
});
check('v0360 incompatible paid volume is released deliberately, never from one remaining clear tile',()=>{
 const p=sandbox(testBuild,{size:31}),e=p.env.__testEngines,st=e.parkState.state;
 p.api.restorePark();
 const root={x:9,y:6},plots=[];
 for(let x=10;x<14;x++)for(let y=5;y<9;y++)plots.push({x,y});
 const k=e.inventory.catalogKind(95);
 p.park.research.inventedItems=[{type:'ride',rideType:95,object:0,category:'rollercoaster'}];e.inventory.invalidateInventory();
 const route=[{p:root,prev:{x:8,y:6},z:16,sd:null,inZ:16,endZ:16,d:2}];
 st.areaPlan={p:root,z:16,route,plots,minimumRoom:12,strategicInvestment:true,intent:{type:95,object:0},allowUnderground:true,month:0,rideReserve:55000};
 assert(e.districtStrategy.activeArea());
 const alternative=e.inventory.catalogKind(15),site={origin:plots[0],anchor:root,footprint:[plots[0]],paths:[],design:{steps:[]}};
 e.districtStrategy.adopt({kind:alternative,site,z:16,args:{rideObject:0},estimatedCost:60000});
 equal(st.areaPlan.intent,{type:15,object:0});
 assert(st.acquisitionJournal.events.some(x=>x.status==='district retargeted'));
 p.park.research.inventedItems.push({type:'ride',rideType:15,object:0,category:'rollercoaster'});e.inventory.invalidateInventory();
 for(const pt of plots.slice(0,15))p.setTile(pt.x,pt.y,[{type:'large_scenery',baseZ:16,clearanceZ:240,isGhost:false}]);
 assert(!e.districtStrategy.activeArea());
 e.districtStrategy.reconcile(e.parkAnalysis.analyse(),p.park.research.inventedItems,200000);
 assert(!st.areaPlan.intent);assert(st.acquisitionJournal.events.some(x=>x.status==='district replan'));
 assert.equal(p.actions.length,0);
});
check('v0360 connected-space lane hands a newly researched coaster a search without destroying its validated flat fallback',()=>{
 const f=networkFixture('bridge',36),{p,e,st,request,ready,snap,profile,item}=f;
 request();assert(ready(),e.networkExpansion.status());
 const initial=e.networkExpansion.readyPlan(snap,200000,false);assert(initial&&initial.project.kind===undefined&&initial.project.item.kind.type===21);
 const native=readyImportFixture(),coaster={kind:e.inventory.catalogKind(99),object:0,design:native.d,score:150,priority:4};
 p.park.research.inventedItems.push({type:'ride',rideType:99,object:0,category:'rollercoaster'});e.inventory.invalidateInventory();
 st.coasterSlots.opened=[0,1,2,3].map((month,i)=>({key:'open:'+i,month,coaster:false}));
 // The initial flat's fixture priority represented a guest service. Use a
 // discretionary normal flat in a second actual ready search.
 initial.project.item.priority=1;
 e.networkExpansion.request([item,coaster],profile,200000,snap);
 assert(!e.networkExpansion.hasReady());assert(e.networkExpansion.status().includes('alternative ride retained'));
 for(let i=0;i<30;i++){p.dt.ticksElapsed+=4;e.networkExpansion.pump(200000);}
 assert(e.networkExpansion.status().includes('coaster investment')||e.networkExpansion.status().includes('Coaster search exhausted'));
 if(e.networkExpansion.job&&e.networkExpansion.job.focus){
   assert(e.networkExpansion.fallbackReady&&e.networkExpansion.fallbackReady.project===initial.project);
   // Inject the completed-negative outcome of this actual focused search,
   // then revalidate the retained real plan on the live mock map.
   e.networkExpansion.exhausted(e.networkExpansion.job);
 }
 assert(e.networkExpansion.hasReady());assert(e.networkExpansion.readyPlan(snap,200000,false));
 assert.equal(p.actions.length,0);
});
function scenarioRun(p,name='Pokey Park'){
 const e=p.env.__testEngines,st=e.parkState.state;
 p.env.scenario.name=name;p.park.name=name;p.env.scenario.status='inProgress';
 p.env.scenario.objective={type:'parkValueBy',parkValue:1500000,year:2};
 p.dt.monthsElapsed=0;p.dt.monthProgress=0;p.dt.ticksElapsed+=1;
 st.profile=2;st.running=true;st.dry=false;
 e.scenarioLearning.start();return {e,st,l:e.scenarioLearning};
}
const SCENARIO_KEY='autonomousParkAI.scenario.v1',ATTEMPT_KEY='autonomousParkAI.scenarioAttempt.v1';
function completeScenario(p,l,status,month){
 p.dt.monthsElapsed=month;p.dt.monthProgress=0;p.dt.ticksElapsed+=256;
 p.env.scenario.status=status;l.sample(true);
}
check('v0410 native scenario failure is persisted once and changes next fresh benchmark preferences',()=>{
 const p=sandbox(testBuild);let {e,st,l}=scenarioRun(p);
 assert(p.parkStorage[ATTEMPT_KEY]);assert(!p.parkStorage[ATTEMPT_KEY].partial);
 const k=e.inventory.catalogKind(52),gentle=e.inventory.catalogKind(21);
 assert.equal(l.bias(k),0);
 for(let i=0;i<5;i++)p.map.rides.push({id:i,type:21,classification:'ride',status:'open'});
 p.park.value=400000;completeScenario(p,l,'failed',16);
 const h=p.sharedStorage[SCENARIO_KEY];assert.equal(h.runs.length,1);assert.equal(h.runs[0].result,'failed');
 assert(!h.runs[0].partial&&!h.runs[0].assisted&&!h.runs[0].mixed);
 l.sample(true);assert.equal(p.sharedStorage[SCENARIO_KEY].runs.length,1);
 // Reload same save: existing terminal is not another benchmark.
 l.reset();p.dt.ticksElapsed+=1;l.start();l.sample(true);assert.equal(p.sharedStorage[SCENARIO_KEY].runs.length,1);
 // New scenario (not the same save): exact same identity; new attempt.
 l.reset();delete p.parkStorage[ATTEMPT_KEY];p.map.rides.splice(0);({e,st,l}=scenarioRun(p));
 assert.equal(l.evidence().failed,1);assert(l.bias(k)>0);assert(l.projectBias({landPurchase:true})>0);
 assert(l.bias(k)>l.bias(gentle));
 const delta=l.bias(k),style=e.buildPriority.styleBias(k);
 st.running=false;l.setPolicy(1);assert.equal(l.bias(k),0);assert.equal(e.buildPriority.styleBias(k),style-delta);
 assert.equal(p.actions.length,0);
});
check('v0410 successful human demonstration guides next attempt without copying tiles or track data',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning;
 l.setMode(1);const {st}=scenarioRun(p);
 p.map.rides.push({id:9,type:52,classification:'ride',status:'open'});
 p.dt.monthsElapsed=1;p.dt.ticksElapsed+=256;l.sample(true);
 p.park.landPrice=900;
 l.observeAction({action:'landbuyrights',args:{setting:0,x1:32,y1:32,x2:64,y2:64},result:{error:0,cost:3600}});
 p.map.rides.push({id:10,type:52,classification:'ride',status:'open'});
 p.park.value=1550000;completeScenario(p,l,'completed',3);
 let h=p.sharedStorage[SCENARIO_KEY];assert.equal(h.runs.length,1);assert.equal(h.runs[0].mode,1);assert.equal(h.runs[0].profile.counts.rollercoaster,2);assert.equal(h.runs[0].profile.land,4);
 assert(!JSON.stringify(h).match(/"layout"|"origin"|"route"|"x1"|"y1"|"rideId"/));
 st.running=false;l.setMode(0);l.reset();delete p.parkStorage[ATTEMPT_KEY];p.map.rides.splice(0);scenarioRun(p);
 assert(l.evidence().success===1&&l.evidence().exact);assert(l.bias(e.inventory.catalogKind(52))>0);
 p.dt.monthsElapsed=2;p.dt.ticksElapsed+=256;assert(l.projectBias({landPurchase:true})>0);
 // Different scenario, same goal: transferable, but weaker.
 l.reset();delete p.parkStorage[ATTEMPT_KEY];scenarioRun(p,'Comparable objective');assert.equal(l.evidence().exact,false);assert.equal(l.evidence().transfer,.3);
});
check('v0410 player training and observation mode never execute construction, ATM, terrain, queue or recovery',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning,st=e.parkState.state;
 p.plugin.main();l.setMode(1);
 assert.equal(e.moduleSettings.autoBuild(),false);assert.equal(e.moduleSettings.autoReview(),false);
 const {st:run}=scenarioRun(p);p.dt.ticksElapsed+=200;e.centralEngine.tick();
 assert(p.actions.length>0);assert(p.actions.every(a=>['ridesetprice','parksetentrancefee','parkmarketing','parksetloan','parksetresearchfunding','parksetparameter','staffhire','stafffire','staffsetpatrolarea'].includes(a[1])));
 assert(!l.allowed({action:'ridecreate',construction:true}));assert(!l.allowed({action:'footpathplace',expansion:true}));
 assert(!l.allowed({action:'ridesetstatus',maintenance:true}));assert(l.allowed({action:'ridesetprice',pricing:true}));
 // In-flight native query cannot be switched into a conflicting mode.
 st.busy=true;l.setMode(2);assert.equal(l.operation(),1);st.busy=false;
 l.setMode(2);assert.equal(l.operation(),2);st.running=true;
 const before=p.actions.length;for(let i=0;i<8;i++){p.dt.ticksElapsed+=128;e.centralEngine.tick();}
 e.centralEngine.cycle(true);assert.equal(p.actions.length,before);
 assert(!l.allowed({action:'ridesetprice',pricing:true}));assert(p.sharedStorage['autonomousParkAI.scenarioPrefs.v1'].mode===2);
});
check('v0410 main menu exposes operation and learning dropdowns plus scenario history',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines;p.plugin.main();p.menu['Autonomous Park AI']();
 const w=p.windows[0],mode=w.findWidget('operationMode'),policy=w.findWidget('scenarioLearning');
 assert(mode&&policy);assert.deepEqual(clone(mode.items),['Autonomous','Player training','Observe only']);
 assert.deepEqual(clone(policy.items),['Off','Learn only','Learn & apply','Apply only']);
 assert.equal(policy.selectedIndex,2);assert.equal(mode.selectedIndex,0);
 assert(w.findWidget('scenario'));w.findWidget('scenario').onClick();assert(p.windows.some(x=>x.title==='Scenario Intelligence'));
 assert(w.widgets.every(a=>a.y>=0&&a.y+a.height<=w.height));
});
check('v0410 off/apply-only do not create attempts; late, cheat and mixed demonstrations are excluded',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning,st=e.parkState.state;
 l.setPolicy(0);scenarioRun(p);assert(!p.parkStorage[ATTEMPT_KEY]);st.running=false;
 l.setPolicy(3);scenarioRun(p);assert(!p.parkStorage[ATTEMPT_KEY]);st.running=false;
 l.setPolicy(2);scenarioRun(p);l.observeAction({action:'cheatset',result:{error:0}});
 completeScenario(p,l,'completed',1);assert(p.sharedStorage[SCENARIO_KEY].runs[0].assisted);
 l.reset();delete p.parkStorage[ATTEMPT_KEY];scenarioRun(p);assert(!l.evidence());
 st.running=false;l.setMode(1);st.running=true;l.start();completeScenario(p,l,'completed',3);
 assert(p.sharedStorage[SCENARIO_KEY].runs[1].mixed);
 l.reset();delete p.parkStorage[ATTEMPT_KEY];p.env.scenario.status='inProgress';p.dt.monthsElapsed=8;p.dt.ticksElapsed+=1;l.start();
 assert(p.parkStorage[ATTEMPT_KEY].partial);
});
check('v0410 scenario attempt resumes across actual plugin reload, terminal outcome stays deduplicated',()=>{
 const p=sandbox(testBuild);let {l}=scenarioRun(p);
 p.dt.monthsElapsed=1;p.dt.ticksElapsed+=256;l.sample(true);
 const saved=clone(p.parkStorage[ATTEMPT_KEY]),global=clone(p.sharedStorage);
 const q=sandbox(testBuild);Object.assign(q.parkStorage,{[ATTEMPT_KEY]:saved});Object.assign(q.sharedStorage,global);
 q.env.scenario.name='Pokey Park';q.park.name='Pokey Park';q.env.scenario.objective={type:'parkValueBy',parkValue:1500000,year:2};
 q.dt.monthsElapsed=1;q.dt.monthProgress=0;
 q.plugin.main();const e=q.env.__testEngines,st=e.parkState.state;st.running=true;st.profile=2;e.scenarioLearning.start();
 assert.equal(q.parkStorage[ATTEMPT_KEY].id,saved.id);
 completeScenario(q,e.scenarioLearning,'failed',16);assert.equal(q.sharedStorage[SCENARIO_KEY].runs[0].id,saved.id);
 const r=sandbox(testBuild);Object.assign(r.sharedStorage,clone(q.sharedStorage));Object.assign(r.parkStorage,clone(q.parkStorage));
 r.env.scenario.name='Pokey Park';r.park.name='Pokey Park';r.env.scenario.objective=q.env.scenario.objective;r.env.scenario.status='failed';r.plugin.main();
 r.env.__testEngines.scenarioLearning.start();r.env.__testEngines.scenarioLearning.sample(true);
 assert.equal(r.sharedStorage[SCENARIO_KEY].runs.length,1);
});

check('v0410 failed performance-regression versions remain visible but not applied to recovery',()=>{
 const p=sandbox(testBuild),{l}=scenarioRun(p);completeScenario(p,l,'failed',16);
 const h=clone(p.sharedStorage[SCENARIO_KEY]);
 for(const version of ['0.40.0','0.40.1','0.40.2','0.40.3','0.40.4','0.40.5']){
  h.runs[0].version=version;const q=sandbox(testBuild);q.sharedStorage[SCENARIO_KEY]=clone(h);
  const {l:next}=scenarioRun(q);assert(!next.evidence());assert.equal(q.sharedStorage[SCENARIO_KEY].runs.length,1);
 }
});
check('v0410 Learning Off has zero strategy bias and v0.36 native R&D priorities remain dynamic for every style',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,st=e.parkState.state,l=e.scenarioLearning;
 l.setPolicy(0);
 p.park.research.inventedItems=[{type:'ride',rideType:28,category:'shop',object:0},{type:'ride',rideType:36,category:'shop',object:1}];
 p.park.research.uninventedItems=[{type:'ride',rideType:30,category:'shop',object:3},{type:'ride',rideType:21,category:'gentle',object:4},{type:'ride',rideType:52,category:'rollercoaster',object:5}];
 const s=e.parkAnalysis.analyse();
 for(let i=0;i<3;i++){st.profile=i;const r=e.research.researchPlan(s);assert(r&&r.basicResearch);assert.equal(r.args.priorities,32);assert.equal(l.researchBias('rollercoaster'),0);}
 p.park.research.inventedItems.push(p.park.research.uninventedItems.shift());
 const masks=[];for(let i=0;i<3;i++){st.profile=i;const r=e.research.researchPlan(s);assert(r&&!r.basicResearch);assert(r.args.priorities&6);masks.push(r.args.priorities);}
 assert.equal(new Set(masks).size,1);assert.equal(l.bias(e.inventory.catalogKind(52)),0);
});

check('v0412 production scenario controls remain and RAM diagnostic is entirely removed',()=>{
 const p=sandbox(production);p.plugin.main();p.menu['Autonomous Park AI']();
 const w=p.windows[0];assert(w.title.includes('Recovery')&&w.findWidget('operationMode')&&w.findWidget('scenarioLearning'));
 w.findWidget('scenario').onClick();const h=p.windows.find(w=>w.title==='Scenario Intelligence');assert(h);
 assert(!w.findWidget('memory'));assert(!production.includes('memoryMonitor'));assert(!production.includes('AI Memory Monitor'));
 for(const n of ['modules','details','monitor','knowledge','scenario'])assert(w.findWidget(n));
 assert.equal(p.actions.length,0);assert.equal(p.env.__testEngines,undefined);h.close();
});
check('v0410 player training can actually execute dynamic pricing through the normal native gateway',()=>{
 const {p,e,st}=orchestrationFixture();
 // End the fixture's pending autonomous proposal before selecting training.
 e.lifecycle.stop('Training test');e.scenarioLearning.setMode(1);st.running=true;st.lastTick=p.dt.ticksElapsed;
 st.staffing=st.finance=st.research=st.marketing=st.parkControl=false;st.ridePrices=st.entryPrices=true;p.flags.unlockAllPrices=true;
 p.park.guestInitialCash=500;p.park.totalRideValueForMoney=900;
 const ride=p.map.getRide(12);Object.assign(ride,{value:100,price:[0,0],excitement:400,intensity:300,nausea:150,flags:1<<1,buildDate:0});
 const before=p.actions.length;
 for(let i=0;i<30&&!(p.actions.slice(before).some(a=>a[0]==='execute'&&a[1]==='parksetentrancefee')&&p.actions.slice(before).some(a=>a[0]==='execute'&&a[1]==='ridesetprice'));i++){p.dt.ticksElapsed+=64;e.centralEngine.tick();}
 const actions=p.actions.slice(before);
 assert(actions.some(a=>a[0]==='execute'&&a[1]==='parksetentrancefee'));
 assert(actions.some(a=>a[0]==='execute'&&a[1]==='ridesetprice'));
 assert(actions.every(a=>['parksetentrancefee','ridesetprice'].includes(a[1])));
});


// v0.41.1: goal-only recovery patch. Preserve geometry and action order.
check('v0411 Pokey reached value floor remains protected, falling forecast triggers cash and build advice',()=>{
 const p=sandbox(testBuild,{park:{value:1494860,cash:425567,guests:959,rating:820}}),e=p.env.__testEngines,st=e.parkState.state;
 st.profile=2;p.dt.monthsElapsed=9;p.dt.monthProgress=0;
 p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};
 e.scenarioLearning.setPolicy(0);
 e.scenario.observeGrowth();let s=e.parkAnalysis.analyse(),c=e.scenario.scenarioStrategy(s);
 assert(c.valueGoal&&!c.valueUrgent);assert.equal(c.valueRemaining,7);assert(c.valueTarget>=1000000);
 assert(e.scenario.missionStatus().includes('value protected'));
 p.dt.monthsElapsed=10;p.dt.ticksElapsed+=150;p.park.value=1200000;e.scenario.observeGrowth();s=e.parkAnalysis.analyse();c=e.scenario.scenarioStrategy(s);
 assert(p.park.value>c.o.value&&c.valueProjected<c.o.value&&c.valueUrgent&&c.valueNeededPerMonth>0);
 assert(e.scenario.scenarioGrowthNeeded(s));assert(e.scenario.missionStatus(true).includes('INVEST'));
 assert.equal(e.loanRepayment.financePlan(s),null);
 assert(e.rideQuota.constructionAdvice(s,{construction:true,kind:{flat:true,cat:'gentle'},priority:1}).recommend);
 assert.equal(p.env.scenario.objective.parkValue,1000000);assert.equal(p.actions.length,0);
 p.env.scenario.status='completed';assert(e.scenario.missionStatus().includes('completed'));assert(!e.scenario.scenarioStrategy(s).valueUrgent);
});
check('v0411 visitor retention warning makes reached timed count actionable only if trend threatens deadline',()=>{
 const p=adPark(2),e=p.env.__testEngines,st=e.parkState.state;
 p.env.scenario.objective={type:'guestsBy',guests:100,year:1};
 p.dt.monthsElapsed=6;p.dt.monthProgress=0;p.park.guests=130;p.park.totalAdmissions=400;
 st.growthSamples=[{m:5,guests:300,admissions:350},{m:6,guests:130,admissions:400}];
 const s=e.parkAnalysis.analyse();let c=e.scenario.scenarioStrategy(s);
 assert.equal(c.gap,0);assert(c.guestAtRisk&&c.urgent&&c.projectedGuests<100);
 assert(e.scenario.scenarioGrowthNeeded(s));assert(e.scenario.missionStatus(true).includes('retention risk'));
 const ad=adPlan(p);assert(ad&&ad.score===272,'eligible promotion can protect the reached target');
 p.flags.forbidMarketingCampaigns=true;assert.equal(adPlan(p),null);p.flags.forbidMarketingCampaigns=false;
 st.growthSamples=[{m:5,guests:120,admissions:350},{m:6,guests:130,admissions:400}];
 c=e.scenario.scenarioStrategy(s);assert(!c.guestAtRisk&&!c.urgent);assert.equal(adPlan(p),null);
 assert.equal(p.actions.length,0);
});
check('v0411 distinct coaster count uses open native ratings, excitement target and length evidence',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines;
 const make=(i,obj,ex,len,status='open')=>({id:i,type:52,status,classification:'ride',object:{index:obj},excitement:ex,intensity:600,nausea:300,totalLength:len});
 p.map.rides.push(make(1,1,825,1300),make(2,1,850,1400),make(3,2,740,1300),make(4,3,830,900),make(5,4,850,undefined),make(6,5,880,1400,'closed'));
 p.env.scenario.objective={type:'10RollercoastersLength',excitement:800,length:1000};
 let c=e.scenario.scenarioStrategy(e.parkAnalysis.analyse());
 assert.equal(c.coasterCount,1);assert.equal(c.coasterGap,9);assert(c.investmentUrgent);
 assert(e.scenario.missionStatus().includes('1/10 qualifying'));assert(e.scenario.missionStatus().includes('native length required'));
 const existing={type:'ride',rideType:52,category:'rollercoaster',object:1},novel={...existing,object:6};
 assert.equal(e.scenario.researchContribution(existing,c),0);assert(e.scenario.researchContribution(novel,c)>0);
 p.env.scenario.objective={type:'10Rollercoasters',excitement:800};
 c=e.scenario.scenarioStrategy(e.parkAnalysis.analyse());assert.equal(c.coasterCount,3);
 assert.equal(p.actions.length,0);
});
check('v0411 income goals distinguish known shortfall from unavailable data; no artificial goal or rule changes',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines;
 p.env.scenario.objective={type:'monthlyFoodIncome',monthlyIncome:50000};p.park.getMonthlyExpenditure=()=>[0,100,0];
 let c=e.scenario.scenarioStrategy(e.parkAnalysis.analyse());assert(c.incomeUrgent&&c.incomeGap===49600);
 assert(e.scenario.researchContribution({type:'ride',rideType:28,object:1},c)>0);
 p.park.getMonthlyExpenditure=()=>[];c=e.scenario.scenarioStrategy(e.parkAnalysis.analyse());
 assert.equal(c.income,null);assert(!c.incomeUrgent);assert.equal(e.scenario.scenarioBuildBias({cat:'shop'}),0);
 assert.equal(e.scenario.researchContribution({type:'ride',rideType:28,object:1},c),0);
 p.env.scenario.objective={type:'finish5Rollercoasters'};assert(e.scenario.missionStatus().includes('manual completion only'));
 assert.equal(p.actions.length,0);
});
check('v0411 native height and guest intensity flags are visible and untouched, awareness off removes advisory scores',()=>{
 const p=sandbox(testBuild,{flags:{forbidHighConstruction:true,preferLessIntenseRides:true}}),e=p.env.__testEngines,st=e.parkState.state;
 p.env.scenario.objective={type:'guestsAndRating',guests:1500};p.park.rating=690;
 e.scenario.scenarioStrategy(e.parkAnalysis.analyse());const goal=e.scenario.missionStatus();
 assert(goal.includes('height restricted')&&goal.includes('gentle guests')&&goal.includes('RATING PROTECTION'));
 assert(p.flags.forbidHighConstruction&&p.flags.preferLessIntenseRides);assert.equal(e.scenario.ratingRisk(),2);
 st.scenarioAware=false;assert(e.scenario.missionStatus().includes('off'));assert.equal(e.scenario.scenarioBuildBias({cat:'rollercoaster'}),0);
 assert.equal(e.scenario.researchContribution({type:'ride',rideType:52,object:3},{coasterGap:9,qualified:{}}),0);
 assert.equal(p.actions.length,0);
});
check('v0411 production scenario window and live monitor show objective without executing game actions',()=>{
 const p=sandbox(production);p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};p.park.value=1494860;
 p.plugin.main();p.menu['Autonomous Park AI']();
 const w=p.windows[0];w.findWidget('scenario').onClick();const h=p.windows.find(x=>x.title==='Scenario Intelligence');
 assert(h);const items=JSON.stringify(h.findWidget('scenarioHistory').items);assert(items.includes('Goal:')&&items.includes('buffer target'));
 w.findWidget('monitor').onClick();const m=p.windows.find(x=>x.title==='AI live monitor');assert(m);
 const monText=m.widgets.filter(x=>/^monLine/.test(x.name||'')).map(x=>x.text).join(' ');
 assert(monText.includes('Goal:'));assert.equal(p.actions.length,0);
});

// v0.41.2: native receipt counting and safe interpretation of pre-fix history.
check('v0412 purchase totals use native cost, ignore repeated and unavailable selection tiles, and count only net open assets',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning;
 p.park.landPrice=900;p.park.constructionRightsPrice=400;l.setMode(1);scenarioRun(p);
 function buy(setting,cost,x2=128,y2=128,extra={}){l.observeAction({action:'landbuyrights',args:{setting,x1:32,y1:32,x2,y2},result:{error:0,cost},...extra});}
 buy(0,2700); // 3 eligible tiles in a 16-tile selection
 buy(0,0); // same tile area, no new purchases
 buy(1,800);buy(1,0);buy(0,900,32,32,{isGhost:true});
 buy(0,900,32,32,{result:{error:1,cost:900}});
 for(let i=0;i<30;i++)l.observeAction({action:'ridecreate',result:{error:0}});
 p.map.rides.push({id:9,type:52,classification:'ride',status:'closed'});
 p.map.rides.push({id:10,type:52,classification:'ride',status:'open'});
 p.map.rides.push({id:11,type:28,classification:'stall',status:'open'});
 completeScenario(p,l,'completed',16);
 const r=p.sharedStorage[SCENARIO_KEY].runs[0];
 assert.equal(r.profile.land,3);assert.equal(r.profile.rights,2);assert(r.profile.acquisitionVerified);
 assert.equal(r.profile.created,2);assert.equal(r.profile.counts.rollercoaster,1);
 assert.equal(r.final.created,2);assert.equal(p.actions.length,0);
});
check('v0412 absent, non-divisible, zero-price or out-of-range receipts remain unknown, not fabricated or treated as zero expansion',()=>{
 for(const [cost,price] of [[undefined,900],[901,900],[0,0],[90000,900]]){
  const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning;p.park.landPrice=price;
  l.setMode(1);scenarioRun(p);
  l.observeAction({action:'landbuyrights',args:{setting:0,x1:32,y1:32,x2:64,y2:64},result:{error:0,cost}});
  completeScenario(p,l,'completed',16);
  const r=p.sharedStorage[SCENARIO_KEY].runs[0];assert.equal(r.profile.land,null);assert.equal(r.profile.rights,null);assert(!r.profile.acquisitionVerified);assert(r.profile.landActivity);
 }
});
check('v0412 old player run has usable ride strategy, no fabricated numeric expansion, and gentle phase-specific expansion hint',()=>{
 const p=sandbox(testBuild),e=p.env.__testEngines,l=e.scenarioLearning;l.setMode(1);scenarioRun(p);
 p.map.rides.push({id:9,type:52,classification:'ride',status:'open'});
 p.dt.monthsElapsed=2;p.dt.ticksElapsed+=256;l.sample(true);
 for(let i=10;i<15;i++)p.map.rides.push({id:i,type:52,classification:'ride',status:'open'});
 completeScenario(p,l,'completed',16);
 const h=clone(p.sharedStorage[SCENARIO_KEY]),r=h.runs[0];
 for(const pt of [r.baseline,r.final,...r.points]){
  delete pt.counterVersion;delete pt.acquisitionVerified;delete pt.landActivity;
  if(pt.month>=5){pt.land=20802;pt.rights=3055;pt.created=3604;}
 }
 r.profile.land=20802;r.profile.rights=3055;r.profile.created=3604;delete r.profile.acquisitionVerified;
 const q=sandbox(testBuild),eq=q.env.__testEngines,lq=eq.scenarioLearning;
 q.sharedStorage[SCENARIO_KEY]=clone(h);scenarioRun(q);
 assert(lq.evidence().success===1&&lq.evidence().playerSuccess===1);
 assert(lq.summary().includes('1 player demo applied'));assert(!lq.evidence().acquisitionWeight);
 q.dt.monthsElapsed=2;q.dt.ticksElapsed+=256;
 assert(lq.bias(eq.inventory.catalogKind(52))>0);assert(!lq.evidence().legacyActivity);
 assert.equal(lq.projectBias({landPurchase:true}),0);
 q.dt.monthsElapsed=15;q.dt.ticksElapsed+=256;
 assert(lq.evidence().legacyActivity>0);assert.equal(lq.evidence().expansion,0);
 assert.equal(lq.projectBias({landPurchase:true}),8);
 assert(lq.expansionSignal({openRides:1}));assert(lq.lines().join(' ').includes('unverified'));
 assert.equal(q.sharedStorage[SCENARIO_KEY].runs[0].profile.land,20802); // original untouched
 assert(!lq.lines().join(' ').includes('20802'));assert(!lq.lines().join(' ').includes('3604'));
 q.park.landPrice=900;lq.observeAction({action:'landbuyrights',args:{setting:0,x1:32,y1:32,x2:32,y2:32},result:{error:0,cost:900}});
 assert(!lq.expansionSignal({openRides:1}));assert.equal(lq.projectBias({landPurchase:true}),0);
});
// Optional local-only integration test, the user's private store is never shipped.
if(process.env.SCENARIO_STORE_FIXTURE)check('v0412 real Pokey Park training store is applicable without replacing history',()=>{
 const p=sandbox(testBuild,{size:128,flags:{freeParkEntry:false}}),e=p.env.__testEngines,l=e.scenarioLearning;
 const j=JSON.parse(fs.readFileSync(process.env.SCENARIO_STORE_FIXTURE,'utf8'));
 const h=j.autonomousParkAI.scenario.v1;
 p.sharedStorage[SCENARIO_KEY]=clone(h);
 p.sharedStorage['autonomousParkAI.scenarioPrefs.v1']=clone(j.autonomousParkAI.scenarioPrefs.v1);l.read();assert.equal(l.operation(),1);assert.equal(l.learningPolicy(),2);l.setMode(0);assert.equal(l.operation(),0);
 p.env.scenario.name='Pokey Park';p.park.name='Pokey Park';p.env.scenario.objective={type:'parkValueBy',parkValue:1000000,year:2};
 p.dt.monthsElapsed=0;p.dt.monthProgress=0;p.dt.ticksElapsed+=1;e.parkState.state.profile=2;e.parkState.state.running=true;l.start();
 assert.equal(l.evidence().success,1);assert.equal(l.evidence().failed,1);assert.equal(l.evidence().playerSuccess,1);
 assert(l.summary().includes('1 player demo applied'));
 p.dt.monthsElapsed=3;p.dt.ticksElapsed+=256;assert(l.bias(e.inventory.catalogKind(52))>0);
 p.dt.monthsElapsed=7;p.dt.ticksElapsed+=256;assert(l.evidence().legacyActivity>0);assert(!l.evidence().acquisitionWeight);
 assert.equal(l.evidence().expansion,0);assert(l.projectBias({landPurchase:true})>0);
 assert.deepEqual(p.sharedStorage[SCENARIO_KEY].runs,h.runs);assert(p.actions.length===0);
 console.log('  Verified real player record: '+l.summary());
});
console.log('\n'+passes+' regression groups passed.');

if(process.exitCode)process.exit(process.exitCode);
