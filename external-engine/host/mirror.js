/* Private external OpenRCT2-shaped data adapter. No native game handles.
 * All original computational motors are loaded after this adapter, in the APK. */
(function(G){
    "use strict";
    var tiles=Object.create(null),objects=Object.create(null),entities={staff:[],guest:[],litter:[]},
        flags={},expenses={},shared=Object.create(null),parkData=Object.create(null),callbacks=Object.create(null),
        timers=[],requests=[],awaiting=null,seq=0,plugin=null,session='',phase='new',mode=0,profile=1,
        lastTick=-1,frames=0,received=0,tickCpu=0,peakCpu=0,log=[],fault='',started=false,headerReady=false,operation=0,policy=0,importJob=null,dirtyShared=false,track=null;
    var management={parksetloan:1,parksetparameter:1,parksetresearchfunding:1,staffhire:1,ridesetprice:1,parksetentrancefee:1,parkmarketing:1};
    var queries={parksetloan:1,parksetparameter:1,parksetresearchfunding:1,staffhire:1,ridesetprice:1,parksetentrancefee:1,parkmarketing:1,ridecreate:1,ridesetstatus:1,ridesetsetting:1,trackplace:1,trackremove:1,footpathplace:1,footpathremove:1,rideentranceexitplace:1,rideentranceexitremove:1,landsetheight:1,landbuyrights:1,smallsceneryremove:1,ridedemolish:1,stafffire:1,staffsetpatrolarea:1};
    function copy(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v));}
    function note(v){log.push(String(v).slice(0,200));if(log.length>40)log.shift();}
    function store(o){return {get:function(k){return copy(o[k]);},set:function(k,v){o[k]=copy(v);if(o===shared)dirtyShared=true;}};}
    G.externalRestoreShared=function(raw){var v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid stored knowledge');merge(shared,v);};
    G.externalExportShared=function(){if(!dirtyShared)return '';dirtyShared=false;return JSON.stringify(shared);};
    function emit(n,e){(callbacks[n]||[]).slice().forEach(function(f){f(e);});}
    function request(operation,name,args,fn){
        // No real game API exists here. Unknown operations fail explicitly.
        if(phase!=='running'||G.context.paused||!queries[name]||(operation==='execute'&&(mode!==1||G.parkExternalControl.status().operation===2||!management[name]||!G.parkExternalControl.status().running||G.externalUI.capture()))){
            if(fn)fn({error:1,errorMessage:'External pilot: native operation not enabled'});
            return;
        }
        if(requests.length>=8){if(fn)fn({error:1,errorMessage:'External native request queue full'});return;}
        requests.push({id:++seq,operation:operation,name:name,args:copy(args),callback:fn});
    }
    G.console={log:note,warn:note,error:note};
    G.registerPlugin=function(p){plugin=p;};
    G.network={mode:'none'};
    G.date={ticksElapsed:0,monthsElapsed:0,monthProgress:0,day:0};
    G.scenario={status:'inProgress',objective:{type:'none'},name:'',parkRatingWarningDays:0};
    G.park={cash:0,bankLoan:0,maxBankLoan:0,rating:0,guests:0,value:0,companyValue:0,totalAdmissions:0,entranceFee:0,guestInitialCash:0,messages:[],
        research:{stage:'initial_research',funding:0,priorities:[],inventedItems:[],uninventedItems:[]},
        getFlag:function(k){return !!flags[k];},getMonthlyExpenditure:function(k){return expenses[k]||[];}};
    G.map={size:{x:0,y:0},rides:[],
        getRide:function(id){return G.map.rides.filter(function(r){return r.id===id;})[0]||null;},
        getTile:function(x,y){return {elements:tiles[y*G.map.size.x+x]||[]};},
        getAllEntities:function(t){return entities[t]||[];},
        getEntity:function(id){var groups=Object.keys(entities);for(var i=0;i<groups.length;i++){var a=entities[groups[i]];for(var j=0;j<a.length;j++)if(a[j].id===id)return a[j];}return null;}};
    // Unsupported native track iterators/descriptor methods are deliberately absent.
    // The existing core's capability checks must not mistake them for real APIs.
    G.externalInstallTrack=function(data,ride){
        if(!data||data.ride.id!==ride||!Array.isArray(data.nodes)||data.nodes.length<1||data.nodes.length>1600||!data.seed||!data.descriptors)throw Error('Invalid native topology');
        // Real graph only; no inferred next/previous or measurements.
        track=data;
        G.map.rides=G.map.rides.filter(function(r){return r.id!==ride;}).concat([data.ride]);
        G.context.getTrackSegment=function(t){return track&&track.descriptors[t]||null;};
        G.map.getTrackIterator=function(p,i){
            if(!track||!p||p.x!==track.seed.x||p.y!==track.seed.y||i!==track.seed.index)return null;
            var at=0,iter={get position(){return track.nodes[at].position;},get segment(){return {type:track.nodes[at].type};},
                next:function(){var n=track.nodes[at].next;if(!Number.isInteger(n)||n<0)return false;at=n;return true;},
                previous:function(){var n=track.nodes[at].previous;if(!Number.isInteger(n)||n<0)return false;at=n;return true;}};
            return iter;
        };
    };
    G.externalClearTrack=function(){track=null;delete G.context.getTrackSegment;delete G.map.getTrackIterator;};
    G.objectManager={getAllObjects:function(t){return objects[t]||[];},getObject:function(t,i){return (objects[t]||[]).filter(function(o){return o.index===i;})[0]||null;}};
    G.context={mode:'normal',paused:false,sharedStorage:store(shared),getParkStorage:function(){return store(parkData);},
        getAllObjects:G.objectManager.getAllObjects,formatString:function(f,n){return String(n);},
        subscribe:function(n,f){(callbacks[n]||(callbacks[n]=[])).push(f);return {dispose:function(){var a=callbacks[n]||[],i=a.indexOf(f);if(i>=0)a.splice(i,1);}};},
        setTimeout:function(f,ms){var id=++seq;timers.push({id:id,at:Date.now()+Math.max(0,ms),f:f});return id;},
        clearTimeout:function(id){timers=timers.filter(function(t){return t.id!==id;});},
        queryAction:function(n,a,f){request('query',n,a,f);},
        executeAction:function(n,a,f){request('execute',n,a,f);}};
    function merge(target,patch){if(patch)Object.keys(patch).forEach(function(k){if(k!=='__proto__'&&k!=='constructor'&&k!=='prototype'&&typeof target[k]!=='function')target[k]=patch[k];});}
    function applyPatch(p){
        if(!p)return;
        merge(G.park,p.park);merge(G.scenario,p.scenario);merge(G.date,p.date);merge(flags,p.flags);merge(expenses,p.expenses);
        if(p.research)merge(G.park.research,p.research);
        if(p.rides)G.map.rides=p.rides;
        if(p.entities)merge(entities,p.entities);
        if(p.objects)merge(objects,p.objects);
        if(typeof p.paused==='boolean')G.context.paused=p.paused;
        if(p.headerComplete===true)headerReady=true;
    }
    function applyRows(rows){
        if(!rows)return;
        if(!Array.isArray(rows)||rows.length>640)throw Error('Oversize tile delta');
        rows.forEach(function(r){
            if(!Array.isArray(r)||r.length!==2||!Number.isInteger(r[0])||r[0]<0||r[0]>=G.map.size.x*G.map.size.y||!Array.isArray(r[1])||r[1].length>96)throw Error('Bad tile delta');
            if(!Object.prototype.hasOwnProperty.call(tiles,r[0]))received++;
            tiles[r[0]]=r[1];
        });
    }
    function runTicks(){
        var target=G.date.ticksElapsed;
        if(G.context.paused)return;
        var begin=Math.max(lastTick+1,target-7);
        var startedAt=Date.now();
        // Catch up at most eight callbacks per frame, no unbounded replay.
        for(var t=begin;t<=target;t++){
            G.date.ticksElapsed=t;
            emit('interval.tick');
            if(Date.now()-startedAt>100)break;
        }
        G.date.ticksElapsed=target;lastTick=target;
        var now=Date.now();timers.filter(function(v){return v.at<=now;}).slice(0,8).forEach(function(v){G.context.clearTimeout(v.id);v.f();});
        tickCpu=Date.now()-startedAt;peakCpu=Math.max(peakCpu,tickCpu);
    }
    function result(value){
        if(!value)return;
        if(!awaiting||value.id!==awaiting.id)throw Error('Unexpected native result ID');
        var req=awaiting;awaiting=null;
        if(req.callback)req.callback(value.result||{error:1,errorMessage:'No native result'});
    }
    function report(id){
        var m=started?G.parkExternalControl.status():{running:false,busy:false,cycles:0,actions:0,decision:'Synchronising park mirror',build:''};
        var a=null;
        while(!awaiting&&requests.length&&requests[0].operation==='execute'&&!m.running){var denied=requests.shift();if(denied.callback)denied.callback({error:1,errorMessage:'Automation stopped'});}
        if(!awaiting&&requests.length){awaiting=requests.shift();a={id:awaiting.id,operation:awaiting.operation,name:awaiting.name,args:awaiting.args};}
        return JSON.stringify({protocol:6,session:session,id:id,kind:'ack',phase:phase,motors:G.parkExternalControl.motorCount,mirror:received,total:G.map.size.x*G.map.size.y,frames:frames,
            ui:started?G.externalUI.collect():[],capture:started?G.externalUI.capture():null,notice:started?G.externalUI.notice():'',engine:m,workerMs:tickCpu,workerPeak:peakCpu,request:a,fault:fault,logs:log.slice(-3)});
    }
    function importPart(p){
        if(!p||mode!==1||G.parkExternalControl.status().running||G.parkExternalControl.status().busy||G.externalUI.capture()){importJob=null;G.externalUI.setNotice('Import refused: stop AI and finish teaching');return;}
        if(!Number.isInteger(p.index)||!Number.isInteger(p.count)||p.count<1||p.count>256||typeof p.data!=='string'||p.data.length>32768){importJob=null;G.externalUI.setNotice('Import refused: invalid chunk');return;}
        if(p.index===0)importJob={id:p.id,count:p.count,next:0,size:0,parts:[]};
        var j=importJob;
        if(!j||j.id!==p.id||j.count!==p.count||j.next!==p.index||j.size+p.data.length>4*1024*1024){importJob=null;G.externalUI.setNotice('Import refused: missing or oversized chunk');return;}
        j.parts.push(p.data);j.next++;j.size+=p.data.length;
        if(j.next<j.count){G.externalUI.setNotice('Importing legacy memory '+j.next+'/'+j.count);return;}
        importJob=null;
        try{G.externalUI.importKnowledge(JSON.parse(j.parts.join('')));}catch(e){G.externalUI.setNotice('Import refused: invalid JSON');}
    }
    G.externalReceive=function(raw){
        var f=JSON.parse(raw);
        if(!f||f.protocol!==6||typeof f.session!=='string'||!Number.isInteger(f.id))throw Error('Protocol 6 required');
        if(f.kind==='hello'){
            if(phase!=='new'||!Number.isInteger(f.width)||!Number.isInteger(f.height)||f.width<8||f.height<8||f.width>512||f.height>512||f.width*f.height>262144||
               !Number.isInteger(f.profile)||f.profile<0||f.profile>2||(f.mode!==0&&f.mode!==1))throw Error('Invalid hello');
            G.externalUI.setup(f.mode,f.uiWidth,f.uiHeight);session=f.session;G.map.size={x:f.width,y:f.height};profile=f.profile;mode=f.mode;operation=Number.isInteger(f.operation)&&f.operation>=0&&f.operation<=2?f.operation:0;policy=Number.isInteger(f.policy)&&f.policy>=0&&f.policy<=3?f.policy:0;phase='sync';return report(f.id);
        }
        if(f.session!==session||phase==='new'||phase==='fault')throw Error('Session mismatch or stopped');
        frames++;applyPatch(f.patch);applyRows(f.rows);
        if(f.kind==='ready'&&(phase!=='sync'||received!==G.map.size.x*G.map.size.y||!headerReady||!plugin||G.context.paused))throw Error('Incomplete park mirror');
        if(['ready','sync','run'].indexOf(f.kind)<0)throw Error('Invalid frame kind');
        // UI motors may initialise on complete metadata, even while tile sync continues.
        // No original tick, native action or learning capture before the complete mirror.
        if(!started&&f.settings){
            var settings=f.settings;
            if(Number.isInteger(settings.profile)&&settings.profile>=0&&settings.profile<=2)profile=settings.profile;
            if(Number.isInteger(settings.operation)&&settings.operation>=0&&settings.operation<=2)operation=settings.operation;
            if(Number.isInteger(settings.policy)&&settings.policy>=0&&settings.policy<=3)policy=settings.policy;
        }
        if(!started&&headerReady&&plugin){plugin.main();G.parkExternalControl.configure(profile,mode,operation,policy);started=true;G.externalUI.menu();}
        if(f.kind==='ready'){phase='running';G.externalUI.setReady();lastTick=G.date.ticksElapsed-1;}
        if(started){
            if(phase==='running'){
                result(f.result);
                if(f.events&&Array.isArray(f.events))f.events.slice(0,16).forEach(function(e){if(e&&typeof e.action==='string')emit('action.execute',e);});
                if(f.captureResult)G.externalUI.complete(f.captureResult);
                if(f.importPart)importPart(f.importPart);
            }
            if(Array.isArray(f.uiEvents))f.uiEvents.slice(0,12).forEach(function(e){G.externalUI.event(e);});
            if(phase==='running'&&(f.kind==='ready'||f.kind==='run')&&!G.externalUI.capture())runTicks();
            G.externalUI.refresh();
        }
        return report(f.id);
    };
})(globalThis);
