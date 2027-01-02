/* Autonomous Park AI v0.48.2 — thin OpenRCT2 bridge.
 * No 167-motor bundle, no AI planner, no global learning, no local fallback.
 * Only native data collection, UI, transport and a conservative native action gateway.
 * MIT / Sebastian Meijer. */
(function(){
    "use strict";
    var PORT=47848,HOST='127.0.0.1',MAX_FRAME=524288,BATCH=384,READ_BUDGET=2,
        socket=null,session='',phase='idle',status='Stopped',wire='',pending=null,seq=0,mode=1,profile=2,operation=0,policy=0,shell=null,mainRemoteId=0,deferredStart=false,deferredTab=null,allowWrites=false,
        cursor=0,total=0,width=0,height=0,hashes=[],rows=[],patch={},metaAt=0,metaJob=null,headerComplete=false,
        initialDone=false,readySent=false,remote=null,returnResult=null,nativeBusy=false,resultNeedsRefresh=false,lastPush=0,lastUi=0,lastMeta=0,
        nativePeak=0,nativeLast=0,requestCount=0,lastRequestId=0,queryReceipt=null,window=null,events=[],lastError='',rtt=0,lastGameTick=-1,remoteWindows={},uiEvents=[],rendering=false,registered=false,captureJob=null,captureResult=null,lastCaptureNonce=0,pendingImport=null;
    var PARK_KEYS=['name','cash','bankLoan','maxBankLoan','rating','guests','value','companyValue','totalAdmissions','entranceFee','guestInitialCash','totalRideValueForMoney','landPrice','constructionRightsPrice','suggestedGuestMaximum','guestGenerationProbability'];
    var FLAG_KEYS=['open','noMoney','freeParkEntry','unlockAllPrices','forbidHighConstruction','forbidLandscapeChanges','forbidTreeRemoval','forbidMarketingCampaigns','preferLessIntenseRides','preferMoreIntenseRides','difficultGuestGeneration','difficultParkRating'];
    var EXPENSES=['ride_construction','ride_runningcosts','land_purchase','landscaping','park_entrance_tickets','park_ride_tickets','shop_sales','shop_stock','food_drink_sales','food_drink_stock','wages','marketing','research','interest'];
    var ELEMENT_KEYS=['type','baseZ','clearanceZ','slope','waterHeight','hasOwnership','hasConstructionRights','ownership','parkFences','isGhost','object','direction','edges','corners','isQueue','isSloped','slopeDirection','surfaceObject','railingsObject','ride','rideIndex','station','stationIndex','trackType','sequence','sequenceIndex','hasChainLift','hasCableLift','brakeBoosterSpeed','colourScheme','entranceType','doorway','quadrant','occupiedQuadrants'];
    var RIDE_KEYS=['id','name','type','classification','status','isEmpty','guestCount','buildDate','excitement','intensity','nausea','price','value','reliability','downtime','age','inspectionInterval','lastInspection','breakdownReason','isBrokenDown','isCrashed','breakdown','lifecycleFlags','flags','mode','operatingMode','object','objectIndex','numTrains','numCarsPerTrain','numStations','totalCustomers','profit','income','totalProfit','stations','vehicles','ratings','maxSpeed','averageSpeed','rideTime','rideLength','totalLength','satisfaction','popularity','excitement','intensity','nausea','measurement','vehicleType','minWaitingTime','maxWaitingTime','departureFlags','operationOption','liftHillSpeed','numberOfCircuits','music'];
    var ENTITY_KEYS=['id','type','staffType','x','y','z','direction','state','subState','energy','happiness','nausea','hunger','thirst','toilet','cash','cashSpent','items','patrolArea','staffOrders','currentRide','currentRideStation','vehicle','ride','nextVehicleOnTrain','velocity'];
    var OBJECT_KEYS=['index','identifier','legacyIdentifier','rideType','flags','height','price','removalPrice','name','sceneryGroup','type','vehicleType','shopItem','shopItems'];
    var OBJECT_TYPES=['ride','station','footpath_surface','footpath_railings','footpath','small_scenery'];
    var MANAGEMENT={parksetloan:1,parksetparameter:1,parksetresearchfunding:1,staffhire:1,ridesetprice:1,parksetentrancefee:1,parkmarketing:1};
    var QUERIES={parksetloan:1,parksetparameter:1,parksetresearchfunding:1,staffhire:1,ridesetprice:1,parksetentrancefee:1,parkmarketing:1,ridecreate:1,ridesetstatus:1,ridesetsetting:1,trackplace:1,trackremove:1,footpathplace:1,footpathremove:1,rideentranceexitplace:1,rideentranceexitremove:1,landsetheight:1,landbuyrights:1,smallsceneryremove:1,ridedemolish:1,stafffire:1,staffsetpatrolarea:1};
    function legal(){try{return context.mode==='normal'&&network.mode==='none';}catch(e){return false;}}
    function scalar(v){return v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&isFinite(v));}
    // Projection only: native objects must not cross the wire or be recursively traversed.
    function value(v,depth){
        if(scalar(v))return typeof v==='string'?v.slice(0,512):v;
        if(!depth||!v||typeof v!=='object')return undefined;
        if(Array.isArray(v))return v.slice(0,256).map(function(x){return value(x,depth-1);});
        var r={},keys=['x','y','z','direction','start','entrance','exit','length','baseZ','index','id','type','ride','rideType','object','identifier','legacyIdentifier','category','flags','excitement','intensity','nausea','position','height','trackLength','queueLength','queueTime','numSegments','numTrains'];
        keys.forEach(function(k){try{var q=value(v[k],depth-1);if(q!==undefined)r[k]=q;}catch(e){}});
        return r;
    }
    function project(o,keys){
        var r={};if(!o)return r;
        keys.forEach(function(k){try{var v=value(o[k],3);if(v!==undefined)r[k]=v;}catch(e){}});
        return r;
    }
    function safeResult(r){
        var out=project(r,['error','errorTitle','errorMessage','cost','ride','rideId','peep','entity','position','expenditureType','errorString','value']);
        if(out.error===undefined)out.error=r?0:1;return out;
    }
    function stop(why){
        var wasMain=!!mainRemoteId;var s=socket;socket=null;session='';pending=null;nativeBusy=false;resultNeedsRefresh=false;returnResult=null;
        phase='idle';status=why||'Stopped';remote=null;captureJob=null;captureResult=null;pendingImport=null;uiEvents=[];allowWrites=false;deferredStart=false;deferredTab=null;closeRemote();queryReceipt=null;if(s){try{s.destroy({});}catch(e){try{s.end();}catch(ignore){}}}
        rows=[];patch={};hashes=[];metaJob=null;events=[];if(wasMain&&why!=='New park: external engine stopped'&&why!=='Park changed; press Start again'&&!shell)openShell();refresh(true);
    }
    function fail(why){lastError=String(why).slice(0,160);stop('Paused: '+lastError);}
    function basic(){
        var f={},p=project(park,PARK_KEYS);
        FLAG_KEYS.forEach(function(k){try{f[k]=!!park.getFlag(k);}catch(e){}});
        var sc=project(scenario,['name','status','parkRatingWarningDays','objective']);
        // Objective has fields not part of generic position/object projection.
        try{sc.objective=project(scenario.objective,['type','year','guests','parkValue','monthlyIncome','excitement','length','rating','rideCount']);}catch(e){}
        return {park:p,flags:f,scenario:sc,date:project(date,['ticksElapsed','monthsElapsed','monthProgress','day']),paused:!!context.paused};
    }
    function mergePatch(p){
        Object.keys(p).forEach(function(k){
            if(k==='objects'||k==='entities'||k==='research'||k==='expenses'){
                var dst=patch[k]||(patch[k]={});Object.keys(p[k]).forEach(function(a){dst[a]=p[k][a];});
            }else patch[k]=p[k];
        });
    }
    function loadMetaJob(i){
        var a,key,kind;
        if(i===0){a=park.research.inventedItems;kind='research';key='inventedItems';}
        else if(i===1){a=park.research.uninventedItems;kind='research';key='uninventedItems';}
        else if(i===2){mergePatch({research:project(park.research,['stage','funding','priorities','lastResearchedItem','expectedItem','progress'])});return null;}
        else if(i===3){a=map.rides;kind='rides';key='rides';}
        else if(i===4){a=map.getAllEntities('staff');kind='entities';key='staff';}
        else if(i===5){a=map.getAllEntities('litter');kind='entities';key='litter';}
        else if(i>=6&&i<6+OBJECT_TYPES.length){
            key=OBJECT_TYPES[i-6];kind='objects';
            a=typeof objectManager!=='undefined'?objectManager.getAllObjects(key):context.getAllObjects(key);
        }else if(i>=6+OBJECT_TYPES.length&&i<6+OBJECT_TYPES.length+EXPENSES.length){
            key=EXPENSES[i-6-OBJECT_TYPES.length];var ex={};
            if(typeof park.getMonthlyExpenditure==='function')try{ex[key]=value(park.getMonthlyExpenditure(key),2)||[];}catch(e){}
            mergePatch({expenses:ex});return null;
        }else return null;
        if(!Array.isArray(a))throw Error('Native '+key+' unavailable');
        // Explicit limits rather than silently pretending an incomplete live fleet is complete.
        var cap=kind==='research'?8192:kind==='objects'?2048:kind==='rides'?512:key==='staff'?512:512;
        if(a.length>cap&&(kind==='rides'||key==='staff'||kind==='research'||kind==='objects'))throw Error('Native '+key+' exceeds pilot cap');
        return {source:a,at:0,cap:Math.min(a.length,cap),out:[],kind:kind,key:key};
    }
    var META_COUNT=6+OBJECT_TYPES.length+EXPENSES.length;
    function workMeta(deadline){
        if(metaAt>=META_COUNT&&!metaJob)return;
        if(!metaJob){metaJob=loadMetaJob(metaAt++);if(!metaJob)return;}
        var j=metaJob,n=0;
        while(j.at<j.cap&&n++<64&&(n===1||Date.now()<deadline)){
            var o=j.source[j.at++];
            if(j.kind==='research'){
                // Only ride entries influence construction/research; retain native category.
                if(o&&o.type==='ride')j.out.push(project(o,['type','rideType','object','category']));
            }else if(j.kind==='rides')j.out.push(project(o,RIDE_KEYS));
            else if(j.kind==='entities')j.out.push(project(o,ENTITY_KEYS));
            else j.out.push(project(o,OBJECT_KEYS));
        }
        if(j.at>=j.cap){
            var p={};if(j.kind==='rides')p.rides=j.out;else{p[j.kind]={};p[j.kind][j.key]=j.out;}
            mergePatch(p);metaJob=null;
        }
    }
    function tileRow(i){
        var x=i%width,y=Math.floor(i/width),a=map.getTile(x,y).elements;
        if(!Array.isArray(a)||a.length>96)throw Error('Unsupported tile '+x+','+y);
        var es=a.map(function(e){return project(e,ELEMENT_KEYS);});
        // Exact per-tile serialized fingerprint avoids resending unchanged data.
        var k=JSON.stringify(es);
        if(hashes[i]===k)return null;
        hashes[i]=k;return [i,es];
    }
    function scan(deadline){
        var n=0;
        while(rows.length<BATCH&&n++<64&&(n===1||Date.now()<deadline)){
            var i=cursor,row=tileRow(i);
            if(row)rows.push(row);
            cursor++;
            if(cursor>=total){initialDone=true;cursor=0;if(captureJob&&captureJob.stage==='sweep')captureJob.stage='walk';break;}
        }
    }
    function send(kind){
        if(!socket||pending)return;
        if(kind==='ready'&&context.paused)return;
        var f={protocol:6,session:session,id:++seq,kind:kind};
        if(kind==='hello'){f.width=width;f.height=height;f.profile=profile;f.mode=mode;f.operation=operation;f.policy=policy;f.uiWidth=ui.width;f.uiHeight=ui.height;}
        else{
            mergePatch(basic());
            if(metaAt>=META_COUNT&&!metaJob&&!headerComplete){headerComplete=true;patch.headerComplete=true;}
            f.patch=patch;f.rows=rows;patch={};rows=[];
            if(!mainRemoteId)f.settings={profile:profile,operation:operation,policy:policy};
            if(returnResult){f.result=returnResult;returnResult=null;resultNeedsRefresh=false;}
            if(events.length){f.events=events;events=[];}
            if(uiEvents.length){f.uiEvents=uiEvents.splice(0,12);}
            if(captureResult){f.captureResult=captureResult;captureResult=null;}
            if(pendingImport&&kind==='run'){
                var j=pendingImport,part=j.raw.slice(j.at*16384,(j.at+1)*16384);
                f.importPart={id:j.id,index:j.at,count:j.count,data:part};j.at++;
                if(j.at===j.count)pendingImport=null;
            }
        }
        var body=JSON.stringify(f)+'\n';if(body.length>MAX_FRAME){fail('Snapshot frame exceeds cap');return;}
        pending={id:f.id,kind:kind,wall:Date.now()};lastPush=Date.now();
        try{socket.write(body);}catch(e){fail('Socket write failed: '+e);}
    }
    function validArgs(a){
        if(!a||typeof a!=='object'||Array.isArray(a))return false;
        var k=Object.keys(a);if(k.length>32)return false;
        return k.every(function(s){var v=a[s];return s!=='__proto__'&&s!=='constructor'&&s!=='prototype'&&scalar(v);});
    }
    function signature(req){return req.name+':'+JSON.stringify(req.args);}
    function validManagement(req){
        var a=req.args;
        if(req.name==='parksetparameter')return (a.parameter===0||a.parameter===1)&&a.value===0;
        if(req.name==='parksetloan')return Number.isSafeInteger(a.value)&&a.value>=0&&a.value<=park.maxBankLoan;
        if(req.name==='parksetresearchfunding')return Number.isInteger(a.fundingAmount)&&a.fundingAmount>=0&&a.fundingAmount<=3&&Number.isInteger(a.priorities)&&a.priorities>=0&&a.priorities<=255;
        if(req.name==='staffhire')return a.autoPosition===true&&Number.isInteger(a.staffType)&&a.staffType>=0&&a.staffType<=3;
        if(req.name==='ridesetprice')return Number.isInteger(a.ride)&&Number.isSafeInteger(a.price)&&a.price>=0&&a.price<=20000&&typeof a.isPrimaryPrice==='boolean';
        if(req.name==='parksetentrancefee')return Number.isSafeInteger(a.value)&&a.value>=0&&a.value<=20000;
        if(req.name==='parkmarketing')return Number.isInteger(a.type)&&a.type>=0&&a.type<=5&&Number.isInteger(a.duration)&&a.duration>=1&&a.duration<=12;
        return false;
    }
    function finishNative(req,result){
        if(!socket||session!==req.session)return;
        nativeBusy=false;
        returnResult={id:req.id,result:safeResult(result)};
        if(req.operation==='query'&&returnResult.result.error===0)queryReceipt={signature:signature(req),wall:Date.now()};
        // The next response gets current basic data. Management may alter
        // ride or staff snapshots: refresh them before delivering its result.
        if(req.operation==='execute'){metaAt=3;metaJob=null;lastMeta=Date.now();resultNeedsRefresh=true;}
    }
    function native(req){
        if(!socket||phase!=='running'||nativeBusy||returnResult||!req||!Number.isInteger(req.id))return;
        req.session=session;requestCount++;
        if(req.id<=lastRequestId){fail('Repeated native request ID');return;}
        lastRequestId=req.id;
        if(!legal()||context.paused||!QUERIES[req.name]||!validArgs(req.args)||['query','execute'].indexOf(req.operation)<0||
          req.operation==='execute'&&(captureJob||!remote||!remote.engine.running||!allowWrites||remote.engine.operation===2||mode!==1||!MANAGEMENT[req.name]||!validManagement(req)||!queryReceipt||queryReceipt.signature!==signature(req)||Date.now()-queryReceipt.wall>10000)){
            finishNative(req,{error:1,errorMessage:'Bridge: operation not enabled in pilot'});return;
        }
        nativeBusy=true;
        if(req.operation==='execute')queryReceipt=null;
        var s=session;
        try{
            context.queryAction(req.name,req.args,function(q){
                if(session!==s||!socket)return;
                if(req.operation==='query'||!q||q.error!==undefined&&q.error!==0){finishNative(req,q);return;}
                if(!legal()||context.paused||phase!=='running'||!allowWrites){finishNative(req,{error:1,errorMessage:'Park stopped or paused'});return;}
                try{context.executeAction(req.name,req.args,function(r){finishNative(req,r);});}catch(e){finishNative(req,{error:1,errorMessage:String(e)});}
            });
        }catch(e){finishNative(req,{error:1,errorMessage:String(e)});}
    }
    function receive(chunk){
        if(!socket)return;
        wire+=String(chunk);
        if(wire.length>65536){fail('Worker reply too large');return;}
        var n=wire.indexOf('\n');if(n<0)return;
        var line=wire.slice(0,n);wire=wire.slice(n+1);
        try{
            var r=JSON.parse(line);
            if(!pending||r.protocol!==6||r.kind!=='ack'||r.session!==session||r.id!==pending.id||r.motors!==167)throw Error('Incompatible worker reply');
            if(r.fault)throw Error(r.fault);
            rtt=Date.now()-pending.wall;
            var kind=pending.kind;pending=null;remote=r;
            if(kind==='hello'){phase='sync';status='Connected; synchronising park';}
            if(kind==='ready'){if(r.phase!=='running')throw Error('Worker did not start');phase='running';status='External GUI connected';}
            if(r.ui)renderRemote(r.ui);
            if(mainRemoteId&&r.engine&&Number.isInteger(r.engine.operation)){
                // Local shell choices are forwarded if they changed while the first descriptor was in flight.
                if(!shell&&remoteWindows[mainRemoteId]&&!remoteWindows[mainRemoteId].settingsApplied){
                    var e=remoteWindows[mainRemoteId];e.settingsApplied=true;
                    [['profile',profile],['operationMode',operation],['scenarioLearning',policy]].forEach(function(a){var idx=e.names.indexOf(a[0]);if(idx>=0)queueUI({window:mainRemoteId,index:idx,name:a[0],kind:'onChange',value:a[1]});});
                }else{operation=r.engine.operation;profile=r.engine.profile;policy=r.engine.policy;}
            }
            if(mainRemoteId&&deferredTab&&(deferredTab!=='analyse'||phase==='running')){var tab=deferredTab;deferredTab=null;dispatchMain(tab);}
            if(phase==='running'&&mainRemoteId&&deferredStart){deferredStart=false;allowWrites=true;dispatchMain('toggle');}
            updateMainSync();
            if(r.capture&&r.capture.nonce!==lastCaptureNonce)beginCapture(r.capture);
            if(r.notice&&r.notice!==lastError){lastError=String(r.notice).slice(0,160);if(typeof ui.showError==='function'&&/refused|retry|unavailable|changed|unsupported|select|disappeared|missing|exceeds|incomplete|ambiguous/i.test(lastError))ui.showError('Training Academy',lastError);}
            if(r.request)native(r.request);
            refresh(false);
        }catch(e){fail('Invalid worker reply: '+e);}
    }
    function start(){
        if(socket){stop('Stopped by player');return;}
        if(!legal()||context.paused){status='Open and unpause a single-player park';refresh(true);return;}
        if(typeof network.createSocket!=='function'){fail('Socket API unavailable');return;}
        width=map.size.x;height=map.size.y;total=width*height;
        if(width<8||height<8||width>512||height>512){fail('Map size not supported by pilot');return;}
        session=String(Date.now())+':'+String(Math.random());cursor=0;hashes=[];rows=[];patch={};metaAt=0;metaJob=null;
        headerComplete=false;initialDone=false;readySent=false;remote=null;returnResult=null;nativeBusy=false;resultNeedsRefresh=false;lastError='';wire='';events=[];pending=null;lastGameTick=-1;requestCount=0;lastRequestId=0;queryReceipt=null;nativePeak=0;lastCaptureNonce=0;captureResult=null;captureJob=null;uiEvents=[];
        phase='connecting';status='Connecting to local APK...';lastPush=Date.now();
        try{
            var s=network.createSocket();socket=s;
            s.on('error',function(e){if(socket===s)fail('Socket: '+String(e||'unavailable/host denied'));});
            s.on('close',function(){if(socket===s)fail('APK disconnected; automation stopped');});
            s.on('data',function(c){if(socket===s)receive(c);});
            s.connect(PORT,HOST,function(){if(socket===s)send('hello');});
        }catch(e){fail(String(e));}
        refresh(true);
    }
    function tick(){
        if(!socket)return; // ZERO park scanning, reading, learning or planning while stopped.
        var now=Date.now(),begin=now,dt=date.ticksElapsed;
        if(!legal()||map.size.x!==width||map.size.y!==height||lastGameTick>dt){stop('Park changed; press Start again');return;}
        lastGameTick=dt;
        if(pending&&now-pending.wall>10000||phase==='connecting'&&now-lastPush>10000){fail('Worker timeout; no local fallback');return;}
        if(nativeBusy&&now-lastPush>10000){fail('Native action timeout');return;}
        if(context.paused)return;
        try{
            if(phase==='sync'||phase==='running'){
                // At most a small wall-time slice per game tick. Native getters
                // themselves may exceed the target; durations are visible.
                var deadline=begin+READ_BUDGET;
                if(metaAt<META_COUNT||metaJob)workMeta(deadline);
                if(Date.now()<deadline&&(!initialDone||captureJob&&captureJob.stage==='sweep'||phase==='running'&&remote&&remote.engine.running)&&rows.length<BATCH)scan(deadline);
                if(captureJob&&captureJob.stage==='walk'&&Date.now()<deadline&&!pending)workCapture(deadline);
                if(phase==='running'&&metaAt===META_COUNT&&!metaJob&&now-lastMeta>2500){lastMeta=now;metaAt=0;}
                if(!pending&&!nativeBusy&&(!resultNeedsRefresh||metaAt>=5&&!metaJob)){
                    if(phase==='sync'&&initialDone&&metaAt>=META_COUNT&&!metaJob&&!readySent){readySent=true;send('ready');}
                    else if(phase==='sync'&&(uiEvents.length||rows.length>=BATCH||now-lastPush>=250))send('sync');
                    else if(phase==='running'&&(returnResult||uiEvents.length||captureResult||pendingImport||rows.length>=BATCH||now-lastPush>=150))send('run');
                }
            }
        }catch(e){fail('Bridge: '+String(e));}
        nativeLast=Date.now()-begin;nativePeak=Math.max(nativePeak,nativeLast);refresh(false);
    }
    function queueUI(e){
        if(!socket||['sync','running'].indexOf(phase)<0||rendering)return;
        if(e.name==='toggle'){
            if(pendingImport)return;
            if(phase!=='running'){deferredStart=!deferredStart;updateMainSync();return;}
            allowWrites=!(remote&&remote.engine.running);if(!allowWrites)queryReceipt=null;
        }
        if(e.kind==='onChange'&&['operationMode','profile','scenarioLearning'].indexOf(e.name)>=0){allowWrites=false;queryReceipt=null;}
        if(uiEvents.length<32)uiEvents.push(e);
    }
    function dispatchMain(name){
        var e=remoteWindows[mainRemoteId],i=e?e.names.indexOf(name):-1;
        if(i>=0)queueUI({window:mainRemoteId,index:i,name:name,kind:'onClick',value:null});
    }
    function updateMainSync(){
        if(phase!=='sync'&&phase!=='running')return;
        var e=remoteWindows[mainRemoteId];if(!e)return;
        var toggle=e.win.findWidget('toggle'),statusLabel=e.win.findWidget('status');
        if(phase==='running'){if(toggle)toggle.text=remote&&remote.engine.running?'Stop automation':'Start automation';return;}
        if(toggle)toggle.text=deferredStart?'Cancel scheduled start':'Start after sync';
        if(statusLabel)statusLabel.text='SYNC '+(remote?remote.mirror+'/'+remote.total:'...')+' | '+['Autonomous','Player training','Observe only'][operation];
    }
    function closeRemote(){
        rendering=true;
        try{Object.keys(remoteWindows).forEach(function(k){try{remoteWindows[k].win.close();}catch(e){}});remoteWindows={};mainRemoteId=0;}
        finally{rendering=false;}
    }
    function renderRemote(ops){
        if(!Array.isArray(ops)||ops.length>24)throw Error('Invalid remote GUI');
        var allowed=['button','label','checkbox','dropdown','listview','groupbox','spinner','textbox'];
        var mutable=['text','isDisabled','isVisible','isChecked','selectedIndex','items'];
        rendering=true;
        try{ops.forEach(function(op){
            var id=op.id,entry=remoteWindows[id];
            if(!Number.isInteger(id)||id<1)throw Error('Invalid GUI id');
            if(op.op==='close'){if(entry){delete remoteWindows[id];if(mainRemoteId===id)mainRemoteId=0;entry.win.close();}return;}
            if(op.op==='focus'){if(entry)entry.win.bringToFront();return;}
            if(op.op==='patch'){
                if(!entry||!Array.isArray(op.widgets))return;
                op.widgets.forEach(function(p){
                    var name=entry.names[p.index],widget=name&&entry.win.findWidget(name);if(!widget)return;
                    mutable.forEach(function(k){if(Object.prototype.hasOwnProperty.call(p,k))try{widget[k]=p[k];}catch(e){console.log('[Park AI] GUI patch '+k+': '+e);}});
                });return;
            }
            if(op.op!=='open'||entry||!op.descriptor)throw Error('Invalid GUI operation');
            var d=op.descriptor;
            if(!Array.isArray(d.widgets)||d.widgets.length>180||typeof d.classification!=='string'||d.classification.indexOf('autonomous-park-ai')!==0||!Number.isFinite(d.width)||!Number.isFinite(d.height)||d.width>1024||d.height>1024)throw Error('Invalid native window');
            var names=[],seen={};
            var ws=d.widgets.map(function(raw,i){
                if(allowed.indexOf(raw.type)<0)throw Error('Unsupported GUI widget '+raw.type);
                var w={},original=raw.name;Object.keys(raw).forEach(function(k){if(k!=='eventTypes'&&k!=='localConnection'&&k!=='__proto__'&&k!=='constructor'&&k.indexOf('on')!==0)w[k]=raw[k];});
                if(!w.name||seen[w.name])w.name='extWidget'+i;seen[w.name]=1;names.push(w.name);
                (raw.eventTypes||[]).forEach(function(k){
                    if(['onClick','onChange','onMouseDown','onMouseUp','onHighlight'].indexOf(k)>=0)w[k]=function(v){queueUI({window:id,index:i,name:original,kind:k,value:scalar(v)?v:null});};
                });if(raw.localConnection)w.onClick=function(){openConnection();};return w;
            });
            if(d.classification==='autonomous-park-ai'){
                mainRemoteId=id;
                if(shell){try{if(Number.isFinite(shell.x))d.x=shell.x;if(Number.isFinite(shell.y))d.y=shell.y;shell.close();}catch(e){}shell=null;}
            }
            var win=ui.openWindow({classification:'park-ai-external-'+id,title:String(d.title||'Autonomous Park AI').slice(0,100),width:d.width,height:d.height,x:d.x,y:d.y,widgets:ws,
                onClose:function(){if(!rendering){delete remoteWindows[id];if(mainRemoteId===id)mainRemoteId=0;queueUI({kind:'close',window:id});}}});
            remoteWindows[id]={win:win,names:names};
        });}finally{rendering=false;}
    }
    // Explicit, read-only native evidence acquisition. All classification,
    // canonicalisation and learning remain in the original APK motors.
    function nativeRide(id){return typeof map.getRide==='function'?map.getRide(id):map.rides.filter(function(r){return r.id===id;})[0];}
    function captureFail(reason){if(!captureJob)return;captureResult={nonce:captureJob.nonce,error:reason};captureJob=null;}
    function beginCapture(req){
        if(!Number.isInteger(req.nonce)||!Number.isInteger(req.ride)||mode!==1||captureJob)return;
        lastCaptureNonce=req.nonce;captureJob={nonce:req.nonce,rideId:req.ride,stage:'sweep',nodes:[],index:{},descriptors:{},direction:'next',last:-1,it:null,seed:null};
        if(typeof map.getTrackIterator!=='function'||typeof context.getTrackSegment!=='function'){captureFail('Native track iterator or descriptor API unavailable');return;}
        cursor=0;
    }
    function locateSeed(r){
        var sts=r.stations||[];
        for(var i=0;i<sts.length;i++){
            var p=sts[i]&&sts[i].start;if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
            var x=Math.floor(p.x/32),y=Math.floor(p.y/32);
            for(var radius=0;radius<=1;radius++)for(var dx=-radius;dx<=radius;dx++)for(var dy=-radius;dy<=radius;dy++){
                var tx=x+dx,ty=y+dy;if(tx<0||ty<0||tx>=width||ty>=height)continue;
                var es=map.getTile(tx,ty).elements;for(var j=0;j<es.length;j++){
                    var e=es[j];if(e.type==='track'&&!e.isGhost&&e.ride===r.id&&[1,2,3].indexOf(e.trackType)>=0){
                        var it=map.getTrackIterator({x:tx*32,y:ty*32},j);
                        if(it&&it.position&&it.segment)return {x:tx*32,y:ty*32,index:j,it:it};
                    }
                }
            }
        }
        throw Error('No verified station iterator');
    }
    function nodeOf(j,it){
        var p=project(it.position,['x','y','z','direction']),t=it.segment&&it.segment.type;
        if(!Number.isInteger(t)||!['x','y','z','direction'].every(function(k){return Number.isInteger(p[k]);}))throw Error('Incomplete native track node');
        var key=[p.x,p.y,p.z,p.direction].join(':');
        if(Object.prototype.hasOwnProperty.call(j.index,key))return j.index[key];
        if(j.nodes.length>=1600)throw Error('Track exceeds pilot evidence cap');
        if(!j.descriptors[t]){
            var raw=context.getTrackSegment(t);if(!raw||!Array.isArray(raw.elements)||!raw.elements.length||raw.elements.length>128)throw Error('Native descriptor missing');
            var elements=raw.elements.map(function(e){return project(e,['x','y','z','clearanceZ']);});
            if(elements.some(function(e){return !['x','y','z'].every(function(k){return Number.isFinite(e[k]);});}))throw Error('Incomplete native descriptor');
            j.descriptors[t]={type:t,elements:elements};
        }
        var a=j.nodes.length;j.index[key]=a;j.nodes.push({position:p,type:t,next:-1,previous:-1});return a;
    }
    function workCapture(deadline){
        var j=captureJob;if(!j)return;
        try{
            if(!j.it){var r=nativeRide(j.rideId);if(!r)throw Error('Ride disappeared');var seed=locateSeed(r);j.seed={x:seed.x,y:seed.y,index:seed.index};j.it=seed.it;j.last=nodeOf(j,j.it);}
            var n=0;while(n++<16&&Date.now()<deadline){
                var forward=j.direction==='next',move=j.it[j.direction];if(typeof move!=='function')throw Error('Native iterator lacks direction');
                if(!j.it[j.direction]()){
                    if(forward){j.direction='previous';j.it=map.getTrackIterator({x:j.seed.x,y:j.seed.y},j.seed.index);j.last=0;continue;}
                    j.stage='done';break;
                }
                var existing=j.nodes.length,a=nodeOf(j,j.it);j.nodes[j.last][j.direction]=a;
                j.nodes[a][forward?'previous':'next']=j.last;
                if(a<existing){if(forward&&a===0){j.stage='done';break;}throw Error('Ambiguous native topology');}
                j.last=a;
            }
            if(j.stage==='done'){
                var live=nativeRide(j.rideId);if(!live)throw Error('Ride disappeared');
                captureResult={nonce:j.nonce,ride:project(live,RIDE_KEYS),nodes:j.nodes,seed:j.seed,descriptors:j.descriptors};captureJob=null;
                if(JSON.stringify(captureResult).length>300000)captureResult={nonce:j.nonce,error:'Native evidence exceeds frame cap'};
            }
        }catch(e){captureFail(String(e));}
    }
    function refresh(force){
        refreshShell();if(!window)return;
        var now=Date.now();if(!force&&now-lastUi<250)return;lastUi=now;
        function set(k,t){var w=window.findWidget(k);if(w)w.text=String(t).slice(0,140);}
        set('toggle',socket?'Disconnect APK':'Connect external GUI');set('status',status);
        set('mirror',remote?'Mirror '+remote.mirror+'/'+remote.total+' | motors '+remote.motors:'Mirror not started');
        set('engine',remote?'Engine '+remote.phase+' | cycles '+remote.engine.cycles+' | actions '+remote.engine.actions:'Engine awaiting connection');
        set('decision',remote?(remote.engine.decision||''):'');
        set('build',remote?(remote.engine.build||''):'');
        set('timing','Native last/peak '+nativeLast+'/'+nativePeak+'ms | RTT '+rtt+'ms');
        set('worker',remote?'APK last/peak '+remote.workerMs+'/'+remote.workerPeak+'ms | RPC '+requestCount:'APK: no calculation data');
        set('warning',mode===0?'Preview: no native changes':'Live management only; no construction writes');
        set('error',lastError);var imp=window.findWidget('importOld');if(imp)imp.isDisabled=!socket||phase!=='running'||mode!==1||!remote||remote.engine.running||remote.engine.busy;
    }
    function open(){
        if(mainRemoteId&&remoteWindows[mainRemoteId]){remoteWindows[mainRemoteId].win.bringToFront();return;}
        if(socket&&remote&&remote.phase==='running'){queueUI({kind:'menu'});return;}
        if(shell){shell.bringToFront();return;}
        openShell();
    }
    function refreshShell(){
        if(!shell)return;
        function set(n,t){var w=shell.findWidget(n);if(w)w.text=t;}
        set('status',socket?'SYNC / '+status:'STOPPED / APK not connected');
        set('toggle',deferredStart?'Cancel scheduled start':'Start automation');
        set('update',socket?'APK '+(remote?remote.mirror+'/'+remote.total:'connecting')+' | Connection':'Connect APK | Connection');
        set('decision',socket?'Settings available; waiting for mirror':lastError||'Connect APK or press Start automation.');
    }
    function openShell(){
        var sw=typeof ui.width==='number'?ui.width:1024,sh=typeof ui.height==='number'?ui.height:768;
        var ww=Math.min(320,Math.max(180,sw-12)),hh=Math.min(340,Math.max(215,sh-40)),compact=hh<300;
        var widgets=[];
        function widget(d){var right=d.x+d.width;d.x=Math.round(d.x*ww/320);d.width=Math.max(1,Math.round(right*ww/320)-d.x);widgets.push(d);}
        function label(n,t,y,x,w){widget({type:'label',name:n,text:t,x:x||8,y:y,width:w||304,height:12});}
        function button(n,t,x,y,w,fn){widget({type:'button',name:n,text:t,x:x,y:y,width:w,height:24,onClick:fn});}
        function drop(n,y,items,sel,fn){widget({type:'dropdown',name:n,x:120,y:y,width:192,height:18,items:items,selectedIndex:sel,onChange:fn});}
        label('status','STOPPED',20);
        button('toggle','Start automation',8,37,148,function(){if(deferredStart){deferredStart=false;refreshShell();return;}deferredStart=true;if(!socket)start();refreshShell();});
        button('analyse','Analyse once',164,37,148,function(){deferredTab='analyse';if(!socket)start();refreshShell();});
        [['modules','Modules'],['details','R&D'],['monitor','Monitor'],['knowledge','Learning'],['scenario','Scenario']].forEach(function(a,i){button(a[0],a[1],8+i*61,68,59,function(){deferredTab=a[0];if(!socket)start();refreshShell();});});
        label('profileLabel','AI style:',101,8,105);drop('profile',98,['Conservative','Balanced','Aggressive'],profile,function(i){profile=i;});
        label('operationLabel','AI mode:',122,8,110);drop('operationMode',119,['Autonomous (management)','Player training','Observe only'],operation,function(i){operation=i;});
        label('policyLabel','Scenario learning:',143,8,110);drop('scenarioLearning',140,['Off','Learn only','Learn & apply','Apply only'],policy,function(i){policy=i;});
        button('update','Connect APK | Connection',8,164,304,function(){openConnection();});
        if(!compact){
            label('park','Guests: - | Rating: -',192);label('cash','Cash: - | Loan: -',208);label('rides','Rides: - | Shops: -',224);label('staff','Staff: -',240);label('stats','Cycles: 0 | Actions: 0',256);
            label('decision','',272);label('moduleState','Autonomous: management only; construction unavailable',288);
        }else label('decision','',193);
        shell=ui.openWindow({classification:'park-ai-external-shell',title:'Autonomous Park AI v0.48.2 - External',width:ww,height:hh,widgets:widgets,onClose:function(){shell=null;}});
        refreshShell();
    }
    function importOld(){
        if(!socket||phase!=='running'||mode!==1||!remote||remote.engine.running||remote.engine.busy||captureJob||pendingImport){lastError='Stop AI; connect in Live management first';refresh(true);return;}
        try{
            var data=context.sharedStorage.get('autonomousParkAI.globalLearning.v1');
            if(!data||data.schema!==1)throw Error('No compatible v0.47 global knowledge found');
            var raw=JSON.stringify(data);if(raw.length>4*1024*1024)throw Error('Legacy memory exceeds 4 MiB transfer limit');
            pendingImport={id:String(Date.now()),raw:raw,at:0,count:Math.ceil(raw.length/16384)};lastError='Sending legacy knowledge in bounded chunks';refresh(true);
        }catch(e){lastError=String(e);refresh(true);}
    }
    function openConnection(){
        if(window){try{window.bringToFront();}catch(e){}return;}
        function label(n,y){return {type:'label',name:n,x:8,y:y,width:304,height:12,text:''};}
        window=ui.openWindow({classification:'autonomous-park-ai-external',title:'Park AI v0.48.2 - Connect APK',width:320,height:260,
            widgets:[label('status',20),
                {type:'button',name:'toggle',x:8,y:36,width:304,height:24,text:'Connect external GUI',onClick:start},
                {type:'dropdown',name:'mode',x:8,y:64,width:148,height:15,items:['Analyse preview','Live management'],selectedIndex:mode,onChange:function(i){if(socket)stop('Mode changed; restart');mode=i;refresh(true);}},
                {type:'dropdown',name:'profile',x:164,y:64,width:148,height:15,items:['Conservative','Balanced','Aggressive'],selectedIndex:profile,onChange:function(i){if(socket)stop('Style changed; restart');profile=i;refresh(true);}},
                label('warning',84),label('mirror',100),label('engine',116),label('decision',132),label('build',148),label('timing',164),label('worker',180),label('error',196),{type:'button',name:'importOld',x:8,y:218,width:304,height:26,text:'Merge original v0.47 knowledge',onClick:importOld}],
            onClose:function(){window=null;}});
        refresh(true);
    }
    function main(){
        if(registered)return;registered=true;
        ui.registerMenuItem('Autonomous Park AI - External v0.48.2',open);
        context.subscribe('interval.tick',tick);
        context.subscribe('map.change',function(){if(socket)stop('New park: external engine stopped');if(window){try{window.close();}catch(e){window=null;}}if(shell){try{shell.close();}catch(e){shell=null;}}});
        // No map.save hook or passive learning/storage; the old learning data remains untouched.
        context.subscribe('action.execute',function(e){
            if(!socket||phase!=='running'||!e)return;
            if(captureJob&&/^(track|ride|land)/.test(e.action))captureFail('Track or terrain changed during reading; retry lesson');
            if(events.length>=16||!QUERIES[e.action]&&!/^(track|ride|land|cheatset)/.test(e.action))return;
            events.push({action:e.action,args:project(e.args,['ride','parameter','value','x','y','z','rideType','staffType','price','modifyType','trackType','direction','setting','station','sequence','x1','y1','x2','y2','type']),isGhost:!!e.isGhost,result:safeResult(e.result)});
        });
    }
    registerPlugin({name:'Autonomous Park AI External',version:'0.48.2',authors:['Sebastian Meijer'],type:'local',licence:'MIT',minApiVersion:34,targetApiVersion:34,main:main});
})();
