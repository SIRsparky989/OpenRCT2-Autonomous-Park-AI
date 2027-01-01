/* Central passive telemetry scheduling. No native game actions; no extra registration
 * or dependency on the original plugin. At most three active train heads per tick. */
function createLiveRideObserverMotor(engines, registerInitializer){
    "use strict";
    var state,generation=-1,active={},pending={},cooldown={},cursor=0,lastTick=-1,lastScan=-999,learned=0,lastError='';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function enabled(){return state.globalLearning&&state.liveTelemetry&&!state.dry&&engines.lifecycle.supported();}
    function reset(){generation=state.generation;active={};pending={};cooldown={};cursor=0;lastTick=-1;lastScan=-999;learned=0;lastError='';}
    function discard(id){delete active[id];delete pending[id];delete cooldown[id];}
    function observe(e){
        if(!e||!engines.actionGateway.validResult(e.result)||['ridecreate','trackplace','trackremove','tracksetbrakespeed','trackrepair','ridedemolish','ridesetsetting','ridesetvehicle','ridevehicle','ridesetstatus','rideentranceexitplace','rideentranceexitremove'].indexOf(e.action)<0)return;
        // Opening a freshly tested ride does not change its track. Identity and
        // vehicle continuity are still checked before any sample is accepted.
        if(e.action==='ridesetstatus'&&(e.args||{}).status===1)return;
        var id=e.action==='ridecreate'?e.result.ride:(e.args||{}).ride;
        if(Number.isInteger(id))discard(id);
        else {active={};pending={};cooldown={};}
    }
    function rideIdentity(r){
        // A complete single-station trip is unambiguous: multi-station rides
        // continue to use existing native ratings and geometry learning.
        var stations=(r.stations||[]).filter(function(s){return s&&s.start&&s.start.x>=0&&s.start.y>=0&&Number.isFinite(s.start.z);});
        if(stations.length!==1||!Number.isInteger(r.mode)||r.mode<0||r.mode>255)return null;
        var s=stations[0].start, ids=r.vehicles||[];
        if(!Number.isInteger(ids[0]))return null;
        return [r.type,r.mode,r.buildDate,ids[0],s.x,s.y,s.z,stations[0].length,r.object&&r.object.identifier,r.numTrains,r.numCarsPerTrain].join(':');
    }
    function eligible(r){
        if(!r||r.classification!=='ride'||engines.learningAccess.blocked(r)||state.incomplete===r.id||['open','testing'].indexOf(r.status)<0||
            engines.incidentRecovery.broken(r)||engines.incidentRecovery.flag(r,10)||engines.incidentRecovery.holds(r.id))return false;
        if(!state.observeTracks){
            if(!state.storageLoaded)engines.parkStorage.restorePark();
            var owned=state.ownedRides[r.id];if(!owned||!engines.assetOwnership.sameRide(owned,r)||engines.assetOwnership.dateDrift(owned,r))return false;
        }
        var k=engines.inventory.catalogKind(r.type);return !!k&&k.cat==='rollercoaster';
    }
    function head(r){
        if(typeof map.getEntity!=='function')return null;
        var c=map.getEntity((r.vehicles||[])[0]);
        return c&&c.ride===r.id&&!c.isCrashed&&['crashing','crashed'].indexOf(c.status)<0?c:null;
    }
    function hasPending(id){return !!pending[id]&&date.ticksElapsed-pending[id].tick<=8192;}
    function scan(now){
        if(now-lastScan<16)return;lastScan=now;
        Object.keys(pending).forEach(function(k){if(!hasPending(k))delete pending[k];});
        var keys=Object.keys(active),n=keys.length,testing=keys.some(function(k){return active[k].testing;});
        if(n>=3&&testing)return;
        var rides=map.rides||[], size=rides.length;
        for(var i=0;i<Math.min(size,12);i++){
            var r=rides[cursor++%size];
            if(active[r.id]||hasPending(r.id)||now<(cooldown[r.id]||0)||n>=3&&r.status!=='testing'||!eligible(r))continue;
            var identity=rideIdentity(r), c=identity&&head(r);if(!c)continue;
            if(n>=3){
                if(testing)break;
                // Reserve access for a real test, preferably replacing an idle
                // observer rather than one already measuring a running train.
                var victim=Object.keys(active).sort(function(a,b){return Number(!!active[a].run)-Number(!!active[b].run)||active[a].start-active[b].start;})[0];
                delete active[victim];cooldown[victim]=now+128;n--;
            }
            active[r.id]={id:r.id,identity:identity,testing:r.status==='testing',head:(r.vehicles||[])[0],start:now,last:-1,armed:false,run:null};n++;
            testing=testing||r.status==='testing';if(n>=3&&testing)break;
        }
    }
    function update(k,now){
        var a=active[k], r=engines.assetOwnership.findRide(a.id);
        if(!eligible(r)||rideIdentity(r)!==a.identity){discard(k);return;}
        var car=head(r), accumulator=engines.telemetryRun;
        if(!car||now-a.start>32768||!a.run&&now-a.start>1024){discard(k);cooldown[k]=now+256;return;}
        if(a.last===now)return;
        // A missed simulation tick invalidates a run rather than inventing time/peaks.
        if(a.last>=0&&now!==a.last+1){a.run=null;a.armed=false;}
        a.last=now;
        if(accumulator.station(car.status)){
            if(a.run){
                var data=accumulator.finish(a.run,true);
                if(data){
                    // Store only after a fresh native rating and native geometry traversal.
                    pending[k]={identity:a.identity,tick:now,data:data};delete active[k];cooldown[k]=now+1024;return;
                }
                a.run=null;
            }
            a.armed=true;return;
        }
        if(!a.run&&a.armed&&accumulator.travelling(car.status)){a.run=accumulator.create();a.armed=false;}
        if(a.run&&(!accumulator.add(a.run,car,r)||a.run.ticks>=32768)){a.run=null;a.armed=false;}
    }
    function pump(){
        if(generation!==state.generation||date.ticksElapsed<lastTick)reset();
        if(!enabled()){if(Object.keys(active).length||Object.keys(pending).length)reset();return;}
        if(context.paused)return;
        var now=date.ticksElapsed;if(now===lastTick)return;lastTick=now;
        try{
            scan(now);
            Object.keys(active).forEach(function(k){try{update(k,now);}catch(e){discard(k);cooldown[k]=now+1024;lastError=String(e);}});
            if(state.monitor&&now%32===0)engines.monitorWindow.refreshMonitor();
        }catch(e){lastError=String(e);}
    }
    function row(data,r,rv,source,d){
        // Only native/verified adjacent geometry may provide reusable pair evidence.
        var steps=engines.layoutOriginality.orderedTrack(d),known={},pairs={};
        for(var i=1;i<steps.length;i++)known[steps[i-1].type+','+steps[i].type]=true;
        if(!d.openTrack&&steps.length)known[steps[steps.length-1].type+','+steps[0].type]=true;
        Object.keys(data.pairs).forEach(function(k){if(known[k])pairs[k]=data.pairs[k];});
        return Object.assign({},data,{pairs:pairs,mode:r.mode,ratings:rv?rv.slice():null,source:source});
    }
    function commit(r,d,rv,source){
        var p=pending[r.id];if(!enabled()||!p||!hasPending(r.id))return false;
        delete pending[r.id];
        if(!eligible(r)||rideIdentity(r)!==p.identity||!engines.nativeTrackReader.freshMeasurement(r))return false;
        // At least some substantial coverage; don't accept a station bounce.
        if(p.data.distinct<Math.max(2,Math.ceil(d.steps.length*.55)))return false;
        try{
            var measured=row(p.data,r,rv,source,d);
            var globalNew=engines.globalMemory.recordTelemetry(r.type,d,measured);
            var localNew=engines.telemetryJournal.record(r,d,measured);
            if(!globalNew&&!localNew)return false;
            if(globalNew)learned++;
            engines.roundMonitor.log('LIVE LEARN '+source+' #'+r.id+' | '+p.data.maxSpeed+' km/h max | G '+p.data.positive+'/'+p.data.negative+'/'+p.data.lateral+' | '+(p.data.airTicks/40).toFixed(2)+'s airtime (game) | '+Object.keys(p.data.pairs).length+' track pairs');
            return true;
        }catch(e){lastError=String(e);return false;}
    }
    function failure(a,r,f){
        if(!enabled()||!f||!f.physics||!r||!a.design)return false;
        var o=active[r.id];if(!o||!o.run||rideIdentity(r)!==o.identity)return false;
        try{
            var data=engines.telemetryRun.finish(o.run,false);if(!data)return false;
            var measured=row(data,r,null,'ai',a.design);
            if(engines.globalMemory.recordTelemetry(r.type,a.design,measured)){
                engines.telemetryJournal.record(r,a.design,measured);
                learned++;engines.roundMonitor.log('LIVE LEARN confirmed speed failure #'+r.id+' | '+data.distinct+' measured pieces | '+data.maxSpeed+' km/h peak');return true;
            }
        }catch(e){lastError=String(e);}
        return false;
    }
    function summary(){return 'Live measurements: '+Object.keys(active).length+' trains | '+Object.keys(pending).length+' awaiting native geometry | '+learned+' new learned runs'+(lastError?' | '+lastError:'');}
    return Object.freeze({reset:reset,observe:observe,pump:pump,hasPending:hasPending,commit:commit,failure:failure,summary:summary});
}
