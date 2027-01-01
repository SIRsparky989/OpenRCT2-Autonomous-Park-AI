/* Incident investigation and recovery state machine. Park-local evidence, no
 * cheats, no forced repair, and no removal of a potentially salvageable ride.
 * Native event/flag contract: OpenRCT2 v0.5.8 Ride.h and openrct2.d.ts. */
function createIncidentRecoveryMotor(engines, registerInitializer) {
    "use strict";
    var state, generation=-1, data, seen={}, lastPoll=-999, storageOK=true, lessonCache=null;
    var KEY='autonomousParkAI.incidents.v1', GLOBAL='autonomousParkAI.recoveryLessons.v1';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function flag(r,b){return !!(r&&typeof r.flags==='number'&&(r.flags&(1<<b)));}
    function broken(r){return flag(r,6)||flag(r,7)||!!(r&&typeof r.breakdown==='string'&&r.breakdown!==''&&r.breakdown!=='none');}
    function crash(r){return flag(r,10);}
    function canObserve(){return !state.dry&&state.autonomous&&state.selfReview&&engines.lifecycle.supported();}
    function identity(r){
        // Station position, ride type, date and ride object distinguish reused IDs.
        var ss=(r.stations||[]).filter(function(s){return s&&s.start&&isFinite(s.start.x)&&isFinite(s.start.y)&&isFinite(s.start.z)&&s.start.x>=0&&s.start.y>=0&&s.length>0;}).map(function(s){return [s.start.x,s.start.y,s.start.z,s.length];});
        return ss.length&&typeof r.buildDate==='number'?JSON.stringify([r.type,r.buildDate,r.object&&r.object.identifier||'',ss]):null;
    }
    function reset(){generation=-1;data=null;seen={};lastPoll=-999;storageOK=true;}
    function load(){
        if(generation===state.generation&&data)return data;
        generation=state.generation;seen={};lastPoll=-999;storageOK=true;
        data={schema:1,rides:{},breakdowns:{}};
        if(!engines.lifecycle.supported())return data;
        try{
            var saved=context.getParkStorage('Autonomous Park AI').get(KEY);
            if(saved&&saved.schema===1&&saved.rides&&saved.breakdowns){data=saved;}
            else if(saved)storageOK=false;
        }catch(e){storageOK=false;}
        return data;
    }
    function persist(){
        if(!storageOK||state.dry||!engines.lifecycle.supported())return false;
        try{context.getParkStorage('Autonomous Park AI').set(KEY,data);return true;}
        catch(e){storageOK=false;engines.roundMonitor.log('Ride recovery storage unavailable: '+String(e));return false;}
    }
    function sameStationIdentity(old,current){
        try{var a=JSON.parse(old),b=JSON.parse(current);return a[0]===b[0]&&a[2]===b[2]&&JSON.stringify(a[3])===JSON.stringify(b[3]);}catch(e){return false;}
    }
    function row(r){var x=load().rides[r.id],key=identity(r);return x&&x.identity&&(x.identity===key||x.journal&&(key&&sameStationIdentity(x.identity,key)||engines.stationRelocation.matchesJournal(x,r)))?x:null;}
    function holds(id){
        var r=engines.assetOwnership.findRide(id),x=r&&row(r);
        return !!(r&&crash(r)||x&&x.stage!=='recovered');
    }
    function advertAllowed(r){return !crash(r)&&!broken(r)&&!holds(r.id);}
    function statusBefore(r){var x=seen[r.id];return r.status!=='closed'?r.status:x&&x.identity===identity(r)&&date.ticksElapsed-x.tick<=128?x.status:'unknown';}
    function recordBreakdown(e){
        if(!canObserve()||!e)return;
        var r=engines.assetOwnership.findRide(e.rideId);if(!r||!identity(r)||typeof e.breakdownReason!=='string')return;
        var d=load(),prev=d.breakdowns[r.id],now=date.ticksElapsed;
        if(prev&&prev.tick===now&&prev.reason===e.breakdownReason&&prev.identity===identity(r))return;
        d.breakdowns[r.id]={identity:identity(r),tick:now,reason:e.breakdownReason,count:prev&&prev.identity===identity(r)?Math.min(100,(prev.count||0)+1):1};
        persist();
    }
    function observeCrash(r,car,into){
        if(!canObserve()||!r||r.classification!=='ride'||!identity(r))return false;
        var d=load(),old=row(r),now=date.ticksElapsed;
        // Crash flags and many cars of a single train report the same incident.
        if(old&&old.stage!=='testing'&&old.stage!=='ready'&&old.stage!=='recovered')return false;
        if(old&&now-old.tick<128&&old.stage!=='testing')return false;
        var b=d.breakdowns[r.id],reason=typeof r.breakdown==='string'&&r.breakdown!=='none'?r.breakdown:'';
        if(!reason&&b&&b.identity===identity(r)&&now-b.tick<=512&&(flag(r,6)||flag(r,7)))reason=b.reason;
        var phase=old&&old.stage==='testing'?'testing':statusBefore(r);
        var a=state.ownedRides[r.id],location=car&&car.trackLocation,tip=!!(a&&(phase==='testing'||phase==='open')&&!reason&&into!=='another_vehicle'&&engines.rideImprovement.atEndpoint(a,r,location));
        var cause=a&&a.repairJournal||old&&old.stage==='testing'&&old.cause==='edit'?'edit':reason?'technical':tip?'endpoint':'unknown', prior=seen[r.id];
        var pastPopularity=prior&&prior.identity===identity(r)&&now-prior.tick<=128?prior.popularity:null;
        var x={id:r.id,identity:identity(r),name:r.name,type:r.type,tick:now,phase:phase,cause:cause,breakdown:reason||null,impact:into||'unknown',
            stage:'pending',originalPhase:old&&old.stage!=='recovered'?(old.originalPhase||old.phase):phase,attempts:old&&old.stage!=='recovered'?old.attempts||0:0,original:old&&old.stage!=='recovered'?old.original:engines.rideQuality.rating(r),
            popularity:old&&old.stage!=='recovered'?old.popularity:(pastPopularity!==null?pastPopularity:typeof r.popularity==='number'&&isFinite(r.popularity)?r.popularity:null),
            customers:isFinite(r.totalCustomers)?r.totalCustomers:null,originalSignature:old&&old.stage!=='recovered'?old.originalSignature:a&&a.design&&a.design.signature||null,changed:old&&old.changed||false,diagnosed:!!(old&&old.stage!=='recovered'&&old.diagnosed)};
        if(old&&old.journal){x.journal=old.journal;x.stage='manual';x.note='Crash during unverified edit';}
        d.rides[r.id]=x;
        if(a){a.retire=false;delete a.failureObserved;if(a.watch)delete a.watch.failure;engines.parkStorage.persistPark();}
        persist();engines.roundMonitor.log('RIDE INCIDENT #'+r.id+' | '+phase+' | '+cause+(reason?' ('+reason+')':''));
        return true;
    }
    function onCrash(e){
        if(!canObserve()||!e||typeof map.getEntity!=='function')return;
        var car=map.getEntity(e.id);if(!car||typeof car.ride!=='number')return;
        engines.parkStorage.restorePark();observeCrash(engines.assetOwnership.findRide(car.ride),car,e.crashIntoType);
    }
    function vehicles(r){
        var out=[];if(typeof map.getEntity==='function')(r.vehicles||[]).forEach(function(id){
            var v=map.getEntity(id);if(v&&v.ride===r.id)out.push(v);
        });return out;
    }
    function poll(){
        if(!canObserve()||context.paused||date.ticksElapsed-lastPoll<16)return;
        load();lastPoll=date.ticksElapsed;engines.parkStorage.restorePark();
        map.rides.forEach(function(r){
            if(r.classification!=='ride')return;
            var id=identity(r);if(!id)return;
            var x=row(r),v=typeof r.flags!=='number'||crash(r)||[42,75,86].indexOf(r.type)>=0||x&&x.stage==='testing'?vehicles(r):[],cv=v.filter(function(c){return c.isCrashed||c.status==='crashed'||c.status==='crashing';})[0];
            if((crash(r)||cv)&&(!x||x.stage==='testing'||x.stage==='ready'||x.stage==='recovered'))observeCrash(r,cv,null);
            // Maintain a live pre-incident status and measured popularity for the next event.
            seen[r.id]={identity:id,status:r.status,tick:date.ticksElapsed,popularity:typeof r.popularity==='number'?r.popularity:null};
        });
    }
    function learn(x,r){
        if(!state.globalLearning||!x||!r)return;
        try{
            var raw=context.sharedStorage.get(GLOBAL)||{schema:1,lessons:[]};
            if(raw.schema!==1||!Array.isArray(raw.lessons))return;
            var rows=raw.lessons.slice(-299);
            rows.push({rideType:r.type,mode:r.mode,cause:x.cause,breakdown:x.breakdown,originalSignature:x.originalSignature,
                solution:x.solution||'native repair and retest',before:x.original,after:engines.rideQuality.rating(r),success:true});
            context.sharedStorage.set(GLOBAL,{schema:1,lessons:rows});lessonCache=rows;
            var a=state.ownedRides[r.id];
            if(a&&engines.assetOwnership.stillOwned(a,r)&&engines.rideQuality.rating(r)){
                engines.globalMemory.record(a.type,a.design,engines.rideQuality.rating(r),{source:'ai'});
                // Only a positively verified improvement is recorded. Do not poison global knowledge with a technical crash.
                engines.learningTrace.result(a,a.design,engines.rideQuality.rating(r),false);
            }
        }catch(e){engines.roundMonitor.log('Recovery lesson storage deferred: '+String(e));}
    }
    function recoveryWindow(r){
        var time=Number(r.totalRideTime);
        if(!Number.isFinite(time)||time<=0)time=Number(r.rideTime);
        if(!Number.isFinite(time)||time<=0)return 16000;
        return Math.max(8000,Math.min(64000,Math.ceil(time*40*3+1600)));
    }
    function recoveryAttempts(x,r){
        // Extra opportunities only after a concrete edit or a documented technical incident.
        return x.cause==='endpoint'&&x.edited?4:x.cause==='technical'&&x.edited?5:3;
    }
    function plan(){
        if(!state.incidentRecoveryEnabled||!canObserve()||!storageOK)return null;
        var d=load(),now=date.ticksElapsed;
        if(!storageOK)return null;
        var ids=Object.keys(d.rides);
        for(var i=0;i<ids.length;i++){
            var x=d.rides[ids[i]],r=engines.assetOwnership.findRide(x.id);
            if(!r||row(r)!==x||x.stage==='recovered'||x.retry>now)continue;
            if(x.cause==='edit'){
                var asset=state.ownedRides[r.id],journal=asset&&asset.repairJournal;
                // Only clear a journal if the exact original native geometry is still intact,
                // AND there was no ambiguous launch setting operation.
                if(journal){
                    if(!journal.launch&&journal.fingerprint&&asset.fingerprint===journal.fingerprint&&
                        engines.assetOwnership.stillOwned(asset,r)&&r.status==='closed'&&engines.rideQuality.emptyRide(r)){
                        delete asset.repairJournal;delete asset.repairProtected;engines.parkStorage.persistPark();
                        if(state.storageError){asset.repairJournal=journal;asset.repairProtected=true;continue;}
                        x.note='Original geometry verified; diagnose with empty native test';persist();
                    }else{
                        if(r.status!=='closed')return make(x,'close');
                        if(x.stage!=='manual'||x.note!=='Interrupted AI edit: geometry or operation setting ambiguous; retained'){
                            x.stage='manual';x.note='Interrupted AI edit: geometry or operation setting ambiguous; retained';persist();
                        }
                        continue;
                    }
                }
            }
            if(x.journal){if(x.stage!=='manual'){x.stage='manual';x.note='Unverified track edit; inspect manually';persist();}continue;}
            if(x.stage==='manual' && x.cause==='unknown' && !x.diagnosed && x.note==='Unknown crash cause; retained for inspection' && engines.rideLifecycle.freefallRecovery(state.ownedRides[r.id],r) && r.status==='closed' && !crash(r) && !broken(r)){
                x.stage='pending';persist();
            }
            if(x.stage==='manual'){
                // A manual inspection can opt back in by explicitly starting a
                // real empty native test; unresolved mutation journals stay protected.
                if(r.status==='testing'&&!crash(r)&&!broken(r)&&engines.rideQuality.emptyRide(r)){
                    x.stage='testing';x.testTick=now;x.sawUntested=!flag(r,1)||!engines.rideQuality.rating(r);x.trains={};x.solution='manual inspection and retest';persist();
                }else continue;
            }
            if(x.stage==='ready'){
                if(r.status==='testing'&&!broken(r)&&!crash(r)&&flag(r,1)&&engines.rideQuality.rating(r))return make(x,'open');
                x.stage='pending';persist();continue;
            }
            if(x.stage==='testing'){
                if(r.status!=='testing'||broken(r)||crash(r)){
                    if(crash(r)){
                        observeCrash(r,null,null);
                        if(r.status!=='closed')return make(row(r)||x,'close');
                        continue;
                    }
                    if(r.status!=='closed'&&r.status!=='testing')return make(x,'close');
                    if(r.status==='closed'&&!broken(r)&&now-x.testTick>256){x.stage='manual';x.note='Native test ended without verified result';persist();}
                    else if(now-x.testTick>recoveryWindow(r)&&!broken(r)){x.stage='manual';x.note='Retest timed out';persist();if(r.status!=='closed')return make(x,'close');}
                    continue;
                }
                var cs=vehicles(r),rv=engines.rideQuality.rating(r);
                if(!rv||!flag(r,1))x.sawUntested=true;
                cs.forEach(function(c){
                    var key=String(c.id);x.trains=x.trains||{};
                    var t=x.trains[key]||(x.trains[key]={departed:false,returned:false});
                    if(c.status==='travelling'||c.status==='departing'||c.status==='travelling_boat')t.departed=true;
                    if(t.departed&&['arriving','unloading_passengers','unloading_passengers_1c','waiting_for_passengers','waiting_to_depart','moving_to_end_of_station'].indexOf(c.status)>=0)t.returned=true;
                });
                var ids2=(r.vehicles||[]),returned=ids2.length>0&&ids2.every(function(k){return x.trains&&x.trains[k]&&x.trains[k].returned;});
                // Fresh native result or a personally observed full test run; old ratings alone never reopen.
                if(now-x.testTick>=160&&rv&&flag(r,1)&&(x.sawUntested||returned)&&x.cause==='edit'){
                    var owned=state.ownedRides[r.id];
                    if(!owned||!engines.assetOwnership.stillOwned(owned,r)||engines.rideQuality.qualityFailure(owned,rv)){
                        x.stage='manual';x.note='Fresh incident test failed quality or ownership; retained closed';persist();return make(x,'close');
                    }
                }
                if(now-x.testTick>=160&&rv&&flag(r,1)&&!engines.rideQuality.extreme(rv)&&(x.sawUntested||returned)){
                    x.stage='ready';persist();return make(x,'open');
                }
                if(now-x.testTick>recoveryWindow(r)){x.stage='manual';x.note='No verified fresh test result';persist();return make(x,'close');}
                continue;
            }
            if(r.status!=='closed')return make(x,'close');
            if(broken(r))continue; // let native mechanics repair, never clear breakdown ourselves
            if(!engines.rideQuality.emptyRide(r))continue;
            if(crash(r))return make(x,'reset');
            if(x.cause==='edit'){
                if(x.attempts>=2||!state.ownedRides[r.id]||!engines.assetOwnership.stillOwned(state.ownedRides[r.id],r)){
                    x.stage='manual';x.note='AI edit incident: diagnostic limit or geometry not verified';persist();continue;
                }
                x.solution='verified original geometry; bounded empty diagnostic test';
            }
            if(x.cause==='unknown'){
                if(!x.diagnosed&&engines.rideLifecycle.freefallRecovery(state.ownedRides[r.id],r)){
                    x.solution='bounded empty freefall diagnostic test (unknown cause)';return make(x,'test');
                }
                x.stage='manual';x.note='Unknown crash cause; retained for inspection';persist();continue;
            }
            if(x.attempts>=recoveryAttempts(x,r)){x.stage='manual';x.note='Recovery attempts exhausted; retained';persist();continue;}
            if(!x.edited&&((x.cause==='technical'&&x.breakdown==='brakes_failure')||x.cause==='endpoint')){
                if(state.autoRepair&&!engines.rideEditSafety.safe(r)){x.note='Waiting for stationary empty train: '+engines.rideEditSafety.reason(r);continue;}
                var edit=state.autoRepair?engines.rideImprovement.candidate(x,r):null;
                if(state.autoRepair&&!edit&&x.breakdown==='brakes_failure')edit=engines.stationRelocation.candidate(x,r);
                if(edit){var p=make(x,'edit');p.edit=edit;return p;}
                if(x.cause==='endpoint'){x.stage='manual';x.note='No safe endpoint extension available';persist();continue;}
                x.solution='native mechanic repair; no compatible approach brake';
            }
            return make(x,'test');
        }
        return null;
    }
    function make(x,op){return {recovery:true,incident:x,op:op,score:400,label:'Ride recovery: '+op+' '+x.name+' #'+x.id,reason:x.cause+' | '+(x.breakdown||x.note||'incident recorded')};}
    function run(p){
        if(!state.incidentRecoveryEnabled||p.op==='edit'&&!state.autoRepair)return;
        var x=p.incident,r=engines.assetOwnership.findRide(x.id),ep=state.epoch,gen=state.generation,round=engines.roundMonitor.latestRound();
        if(!r||row(r)!==x||!storageOK)return;
        state.busy=true;
        function alive(){var live=engines.assetOwnership.findRide(x.id);return gen===state.generation&&ep===state.epoch&&state.running&&state.incidentRecoveryEnabled&&(p.op!=='edit'||state.autoRepair)&&canObserve()&&!context.paused&&live&&row(live)===x;}
        function done(ok,msg){if(gen!==state.generation)return;if(ep!==state.epoch){engines.lifecycle.finish();return;}
            if(!ok){x.retry=date.ticksElapsed+256;if(p.op==='test'||p.op==='reset'){x.nativeRejects=(x.nativeRejects||0)+1;if(x.nativeRejects>=3){x.stage='manual';x.note='Native '+p.op+' rejected three times; retained for inspection';}}}else x.nativeRejects=0;
            persist();state.decision=msg;engines.roundMonitor.event(round,ok?'RECOVERY OK':'RECOVERY DEFERRED',msg);engines.roundMonitor.outcome(round,ok?'Completed':'Deferred');engines.lifecycle.finish();}
        if(p.op==='edit'){
            (p.edit.kind==='shift station for approach brake'?engines.stationRelocation:engines.rideImprovement).run(x,r,p.edit,alive,persist,function(ok,msg){
                if(!alive()){done(false,'Recovery edit interrupted');return;}
                if(ok){x.identity=identity(engines.assetOwnership.findRide(x.id));x.edited=true;x.changed=true;x.solution=p.edit.kind;}else if(!x.journal&&msg.indexOf('budget deferred')<0){x.edited=true;if(x.cause==='endpoint')x.stage='manual';}
                done(ok,msg);
            });return;
        }
        var status=p.op==='open'?1:p.op==='test'?2:0,args={ride:x.id,status:status};
        function eligible(){
            var v=engines.assetOwnership.findRide(x.id);
            if(!alive())return false;
            if(p.op==='close')return v.status!=='closed';
            if(p.op==='reset')return v.status==='closed'&&crash(v)&&!broken(v)&&engines.rideQuality.emptyRide(v);
            if(p.op==='test')return v.status==='closed'&&!crash(v)&&!broken(v)&&engines.rideQuality.emptyRide(v)&&x.stage==='pending';
            return v.status==='testing'&&x.stage==='ready'&&!crash(v)&&!broken(v)&&flag(v,1)&&!!engines.rideQuality.rating(v)&&!engines.rideQuality.extreme(engines.rideQuality.rating(v));
        }
        if(!eligible()){done(false,'Ride recovery no longer eligible');return;}
        try{context.queryAction('ridesetstatus',args,function(q){
            if(!alive()){done(false,'Recovery status query interrupted');return;}
            if(!eligible()||!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&typeof q.cost==='number'&&q.cost>0&&park.cash-q.cost<engines.reserves.cashReserve())){done(false,'Native recovery status query rejected: '+engines.actionGateway.errorText(q));return;}
            context.executeAction('ridesetstatus',args,function(res){
                if(!alive()){done(false,'Recovery status response interrupted');return;}
                var v=engines.assetOwnership.findRide(x.id);
                if(!engines.actionGateway.validResult(res)||v.status!==['closed','open','testing'][status]||p.op==='reset'&&crash(v)){done(false,'Native recovery status not verified');return;}
                if(p.op==='test'){if(x.cause==='unknown')x.diagnosed=true;x.stage='testing';x.testTick=date.ticksElapsed;x.sawUntested=!flag(v,1)||!engines.rideQuality.rating(v);x.trains={};x.attempts++;}
                if(p.op==='open'){
                    x.stage='recovered';x.reopened=date.ticksElapsed;x.customers=isFinite(v.totalCustomers)?v.totalCustomers:null;x.promotionUsed=false;
                    var a=state.ownedRides[x.id];if(a){a.retire=false;a.reviewed=true;a.tick=date.ticksElapsed;delete a.failureObserved;delete a.failureLearned;delete a.repairAwait;a.watch={last:-1,heads:{},warnings:engines.rideQuality.warningSnapshot(a.id)};}
                    if(a&&x.originalPhase==='testing')engines.coasterMix.record(a,v,a);
                    learn(x,v);
                }
                state.actions++;done(true,p.label+' verified');
            });
        });}catch(e){done(false,String(e));}
    }
    function promotion(r){
        var x=row(r);
        if(!x||x.stage!=='recovered'||x.originalPhase!=='open'&&x.phase!=='open'||x.promotionUsed||!advertAllowed(r)||r.status!=='open'||date.ticksElapsed-x.reopened>16384||date.ticksElapsed-x.reopened<256)return null;
        var rv=engines.rideQuality.rating(r),q=(r.stations||[]).reduce(function(n,s){return Math.max(n,s.queueTime||0);},0);
        if(!rv||rv[0]<400||q>=5||x.popularity===null||x.popularity<40)return null;
        if(typeof r.popularity==='number'&&r.popularity>=x.popularity*.8)return null;
        return x;
    }
    function promoted(id){var r=engines.assetOwnership.findRide(id),x=r&&row(r);if(x&&x.stage==='recovered'){x.promotionUsed=true;persist();}}
    // Only confirmed, successful endpoint extensions influence future launch generation.
    // Technical/unknown failures do not penalize the original design or ride family.
    function heightBias(type,mode){
        if(!state.globalLearning)return 0;
        if(!lessonCache){try{var raw=context.sharedStorage.get(GLOBAL);lessonCache=raw&&raw.schema===1&&Array.isArray(raw.lessons)?raw.lessons:[];}catch(e){return 0;}}
        return Math.min(2,lessonCache.filter(function(l){return l.success===true&&l.rideType===type&&l.mode===mode&&l.cause==='endpoint'&&l.solution==='extend ascending endpoint';}).length);
    }
    function summary(){
        var values=Object.keys(load().rides).map(function(k){return data.rides[k];}).filter(function(x){var r=engines.assetOwnership.findRide(x.id);return r&&row(r)===x;});
        var pending=values.filter(function(x){return x.stage!=='recovered';}), latest=pending.sort(function(a,b){return b.tick-a.tick;})[0];
        return values.length?'Ride incidents: '+pending.length+' pending / '+values.filter(function(x){return x.stage==='recovered';}).length+' recovered'+(latest?' | #'+latest.id+' '+latest.stage+' / '+(latest.note||latest.breakdown||latest.cause):''):'';
    }
    return Object.freeze({identity:identity,reset:reset,recordBreakdown:recordBreakdown,onCrash:onCrash,poll:poll,holds:holds,advertAllowed:advertAllowed,broken:broken,flag:flag,plan:plan,run:run,promotion:promotion,promoted:promoted,summary:summary,heightBias:heightBias});
}
