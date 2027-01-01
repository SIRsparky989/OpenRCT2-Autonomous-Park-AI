/* Explicit teacher preferences, separate from native measurement claims.
 * Global backup contains lessons; the in-progress renovation is park-local. */
function createTrainingAcademyMotor(engines,registerInitializer){
    "use strict";
    var state,revision=-1,rows=[],session=null,generation=-1,requests=[],requestNote="";
    var KEY='autonomousParkAI.trainingAcademy.session.v1';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function environment(){
        return engines.scenario.guestPreference().gentle?'gentle':engines.coasterStrategy.restricted()?'restricted':'standard';
    }
    function store(){return context.getParkStorage('Autonomous Park AI');}
    function active(){
        if(generation!==state.generation){session=null;requests=[];requestNote="";generation=state.generation;
            try{var s=store().get(KEY);if(s&&s.schema===1&&s.before)session=s;}catch(e){}
        }
        return session;
    }
    function save(s){store().set(KEY,s);session=s;generation=state.generation;}
    function learningEnabled(){return engines.lifecycle.supported()&&!state.dry&&state.globalLearning;}
    function usable(){return learningEnabled()&&!state.busy;}
    function snapshot(r){
        if(!r||engines.learningAccess.blocked(r)||!engines.nativeTrackReader.freshMeasurement(r))return null;
        var k=engines.inventory.catalogKind(r.type);
        if(!k||k.cat!=='rollercoaster')return null;
        var j=engines.nativeTrackReader.read(r),d=j&&engines.nativeTrackReader.design(j,r);
        if(!d)return null;
        var rv=engines.rideQuality.rating(r),layout=engines.globalMemory.layoutKey(r.type,d);
        if(!rv||!layout)return null;
        return {type:r.type,layout:layout,family:engines.launchQuality.family(r.type,d),context:environment(),ratings:rv.slice(),design:d};
    }
    function identity(r){return r&&[r.id,r.type,r.object&&r.object.identifier||r.object,r.buildDate].join(':');}
    // Build date, vehicle object, name, station positions and operating mode
    // are mutable during a teacher renovation. The park-local ride ID/type
    // survive legitimate edits; successful deletion/recreation ends its lease.
    function matches(s,r){return !!(s&&r&&!s.invalidated&&r.id===s.rideId&&r.type===s.before.type&&r.classification==='ride');}
    function invalidate(s,reason){
        if(!s||s.invalidated)return;
        try{save(Object.assign({},s,{invalidated:reason}));}catch(e){session=Object.assign({},s,{invalidated:reason});}
    }
    function observe(e){
        if(!e||!engines.lifecycle.supported()||!engines.actionGateway.validResult(e.result)||e.isClientOnly===true)return;
        var a=e.args||{},id=e.action==='ridecreate'?e.result.ride:a.ride;
        if(!Number.isInteger(id))return;
        var s=active();
        if(['trackplace','trackremove','tracksetbrakespeed','trackrepair','ridesetsetting','ridesetvehicle','ridevehicle','rideentranceexitplace','rideentranceexitremove'].indexOf(e.action)>=0){
            var live=engines.assetOwnership.findRide(id);
            if(live)requests.forEach(function(q){if(q.id===id&&q.type===live.type)q.identity=identity(live);});
            return;
        }
        if(['ridecreate','ridedemolish'].indexOf(e.action)<0)return;
        if(e.action==='ridecreate'||a.modifyType===0||!engines.assetOwnership.findRide(id)){
            var count=requests.length;
            requests=requests.filter(function(q){return q.id!==id;});
            if(count!==requests.length)requestNote='Queued lesson cancelled: original ride deleted/recreated.';
            if(s&&s.rideId===id&&!s.invalidated)invalidate(s,'Ride deleted or recreated during teaching.');
        }
    }
    function lesson(list,v,label,from){
        var item={type:v.type,layout:v.layout,family:v.family,context:v.context,label:label,ratings:v.ratings.slice()};
        if(from)item.from=from;
        return list.filter(function(x){return x.layout!==item.layout||x.context!==item.context;}).concat([item]);
    }
    function persist(v,label,from){
        var db=engines.globalMemory.snapshot();
        db.teachings=lesson(db.teachings||[],v,label,from);
        engines.globalMemory.commitSnapshot(db);
    }
    function saveLesson(r,label,v){
        if(label==='learn'&&engines.globalMemory.ratingEvidence(v.ratings,false).hard)return 'Cannot endorse a severely failed native test. Renovate and retest first.';
        try{
            persist(v,label);
            var source=state.ownedRides[r.id]&&engines.assetOwnership.stillOwned(state.ownedRides[r.id],r)?'ai-native':engines.playerTrackObserver.info(r.id).source;
            engines.globalMemory.record(v.type,v.design,v.ratings,{source:source});
            engines.liveRideObserver.commit(r,v.design,v.ratings,source);
            return (label==='learn'?'Learned verified design':'Rejected design family')+' | '+v.context+' | '+v.ratings.join('/');
        }catch(e){return 'Not saved: '+String(e);}
    }
    function mark(r,label){
        if(!learningEnabled())return 'Enable global learning in a live single-player park.';
        if(active())return 'Finish or cancel the renovation teaching session first.';
        engines.parkStorage.restorePark();
        var k=r&&engines.inventory.catalogKind(r.type);
        if(!r||r.classification!=='ride'||!k||k.cat!=='rollercoaster')return 'Select a coaster.';
        if(engines.learningAccess.blocked(r)){
            // Keep one explicit request per ride; never infer a verified lesson.
            requests=requests.filter(function(q){return q.id!==r.id;});
            requests.push({id:r.id,type:r.type,label:label,identity:identity(r),context:environment()});
            requestNote='Queued #'+r.id+' | waiting for safe verified geometry';
            return requestNote;
        }
        var v=snapshot(r);if(!v)return 'Select a coaster with a completed native test and verified track.';
        requestNote='';
        requests=requests.filter(function(q){return q.id!==r.id;});
        return saveLesson(r,label,v);
    }
    function queuedStatus(){active();return (requests.length?'Lessons waiting: '+requests.length+' | ':'')+requestNote;}
    function processRequests(){
        if(!requests.length||!learningEnabled()||context.paused)return;
        var q=requests.shift(),r=engines.assetOwnership.findRide(q.id);
        // Lifetime events invalidate known deletion/reuse. A changed identity
        // without proof is ambiguous; ask the teacher to select again.
        if(!r||r.type!==q.type||identity(r)!==q.identity||environment()!==q.context){
            requestNote='Queued lesson cancelled: ride identity or scenario changed; select again.';return;
        }
        if(engines.learningAccess.blocked(r)){requests.push(q);return;}
        var v=snapshot(r);
        if(!v){requests.push(q);requestNote='Queued #'+q.id+' | waiting for completed native test';return;}
        requestNote=saveLesson(r,q.label,v)+' | #'+q.id;
        engines.roundMonitor.log('ACADEMY '+requestNote);
    }
    function begin(r){
        if(!usable()||active())return 'Wait for AI to become idle; enable global learning.';
        var v=snapshot(r);if(!v)return 'A verified completed test is required before teaching.';
        try{
            var b={type:v.type,layout:v.layout,family:v.family,context:v.context,ratings:v.ratings};
            save({schema:1,rideId:r.id,identity:identity(r),tracking:'lifetime',rideName:String(r.name||''),resumeAfter:!!state.running,before:b,started:date.ticksElapsed,cleared:false});
            engines.lifecycle.stop('Training Academy: player renovation in progress');
            return 'AI paused. Edit and test this coaster. Finish + learn saves the lesson'+(active().resumeAfter?' and resumes AI.':'; AI was already stopped.');
        }catch(e){return 'Teaching not started: '+String(e);}
    }
    function pump(){
        var s=active();if(!s){try{processRequests();}catch(e){requestNote='Queued lesson could not be verified: '+String(e);}return;}
        if(state.running)engines.lifecycle.stop('Training Academy: finish or cancel session first');
        var r=engines.assetOwnership.findRide(s.rideId);
        if(s.invalidated)return;
        if(!matches(s,r)){invalidate(s,'Original ride is missing or has a different ride type.');return;}
        if(!s.cleared&&!engines.nativeTrackReader.freshMeasurement(r)){
            try{var n=Object.assign({},s,{cleared:true});save(n);}catch(e){}
        }
    }
    function finish(selected){
        var s=active();if(!s||!usable())return 'No active teaching session, or learning unavailable.';
        var r=engines.assetOwnership.findRide(s.rideId);
        if(s.invalidated||!matches(s,r))return 'Original ride deleted or no longer identifiable. Baseline retained; cancel to end session.';
        if(arguments.length&&(!selected||selected.id!==s.rideId||selected.type!==s.before.type))return 'Select the original teaching ride #'+s.rideId+' before finishing.';
        // Sessions begun in v0.25.0 did not track native lifetime events.
        // Never silently discard them, or accept an ambiguous ID reuse.
        // The player explicitly confirms the same ride after a metadata drift.
        if(s.tracking!=='lifetime'&&identity(r)!==s.identity){
            var confirmed=s.recovery&&s.recovery.identity===identity(r)&&s.recovery.name===String(r.name||'');
            if(!confirmed){
                try{save(Object.assign({},s,{recovery:{identity:identity(r),name:String(r.name||'')}}));}
                catch(e){return 'Baseline retained; could not save identity confirmation: '+String(e);}
                return 'Same ride ID/type, changed metadata. If this is your original coaster, click Finish + learn again to confirm. Baseline retained.';
            }
            try{
                s=Object.assign({},s,{tracking:'lifetime',rideName:String(r.name||'')});save(s);
            }catch(e){return 'Could not recover session: '+String(e);}
        }
        var v=snapshot(r);if(!v||v.layout===s.before.layout)return 'Change the track and complete a native test first.';
        var run=engines.telemetryJournal.freshFor(r,v.design,s.started,v.ratings);
        if(!run&&!s.cleared)return 'Waiting for evidence of a fresh native test (not old ratings).';
        if(v.context!==s.before.context)return 'Scenario constraints changed. Cancel and restart teaching.';
        var old=s.before.ratings,now=v.ratings,improved=now[0]>old[0]&&now[1]<=Math.max(950,old[1])&&now[2]<=Math.max(700,old[2])&&!engines.globalMemory.ratingEvidence(now,false).hard;
        try{
            // A successful lesson keeps the rejected original as negative
            // guidance and the teacher's replacement as positive evidence.
            var db=engines.globalMemory.snapshot(),list=db.teachings||[];
            if(improved)list=lesson(lesson(list,s.before,'reject'),v,'learn',s.before.layout);
            else list=lesson(list,v,'reject',s.before.layout);
            db.teachings=list;engines.globalMemory.commitSnapshot(db);
            engines.globalMemory.record(v.type,v.design,v.ratings,{source:'player'});
            save(null);
        }catch(e){return 'Teaching not finished: '+String(e);}
        var msg=(improved?'Improved design learned':'No verified quality improvement; result saved without endorsement')+' | '+old.join('/')+' -> '+now.join('/');
        // Resume ONLY after durable lesson + session completion, and only if
        // automation was running when the manual renovation began.
        if(s.resumeAfter===true){
            try{if(engines.lifecycle.start('AI resumed after teaching.',false))return msg+'; AI resumed.';}
            catch(e){return msg+'; AI resume failed: '+String(e);}
            return msg+'; AI could not resume.';
        }
        return msg+'; AI stays stopped.';
    }
    function cancel(){
        var s=active();if(!s){if(requests.length){requests=[];requestNote='Queued lessons cancelled.';return requestNote;}return 'No active teaching session.';}
        try{
            save(null);
            if(s.resumeAfter===true)
                return engines.lifecycle.start('AI resumed after cancelled teaching.',false)?'Session cancelled. AI resumed.':'Session cancelled. AI could not resume.';
            return 'Session cancelled. AI stays stopped.';
        }catch(e){return 'Cancel failed: '+String(e);}
    }
    function assess(type,d){
        if(!state.globalLearning||!d||!d.steps)return {score:0,reject:false};
        if(revision!==engines.globalMemory.revision){
            try{rows=engines.globalMemory.snapshot().teachings||[];}catch(e){rows=[];}
            revision=engines.globalMemory.revision;
        }
        if(!rows.length)return {score:0,reject:false};
        var c=environment(),layout=engines.globalMemory.layoutKey(type,d),family=engines.launchQuality.family(type,d),positive=false,negative=false,exact=null;
        rows.forEach(function(v){
            if(v.context!==c||v.type!==type)return;
            if(v.layout===layout)exact=v.label;
            if(v.family===family){if(v.label==='reject')negative=true;else positive=true;}
        });
        if(exact==='reject')return {score:-200,reject:true,reason:'teacher rejected this exact layout ('+c+')'};
        return {score:exact==='learn'?55:positive?30:negative?-30:0,reject:false};
    }
    return Object.freeze({environment:environment,active:active,mark:mark,begin:begin,pump:pump,observe:observe,finish:finish,cancel:cancel,assess:assess,queuedStatus:queuedStatus});
}
