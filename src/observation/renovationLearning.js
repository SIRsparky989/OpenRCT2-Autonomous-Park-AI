/* Passive before/after experiments. Accept completed native tests,
 * even without guests. Legacy lessons are migrated from stored geometry. */
function createRenovationLearningMotor(engines, registerInitializer){
    "use strict";
    var state,generation=-1,pending={},baselines={},queries={},rated={},cursor=0,loaded=false,globalCache=null;
    var PARK='autonomousParkAI.renovationObservations.v1',GLOBAL='autonomousParkAI.renovationLessons.v1';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){generation=state.generation;pending={};baselines={};queries={};rated={};loaded=false;cursor=0;globalCache=null;}
    function enabled(){return state.globalLearning&&state.observeTracks&&state.renovationLearning&&!state.dry&&engines.lifecycle.supported();}
    function storage(){return context.getParkStorage('Autonomous Park AI');}
    function load(){
        if(generation!==state.generation)reset();
        if(!loaded){
            try{var v=storage().get(PARK);if(v&&v.schema===1&&v.pending){pending=v.pending;baselines=v.baselines||{};}}catch(e){}
            loaded=true;
        }
    }
    function persist(){try{storage().set(PARK,{schema:1,pending:pending,baselines:baselines});return true;}catch(e){return false;}}
    function stable(r){return [r.id,r.type,r.name,r.object&&r.object.identifier||''].join('|');}
    function view(r,learn){
        if(!r||r.classification!=='ride'||!engines.nativeTrackReader.freshMeasurement(r))return null;
        var rv=engines.rideQuality.rating(r),j=engines.nativeTrackReader.read(r);
        if(!rv||!j||j.steps.length<2)return null;
        var stations=(r.stations||[]).map(function(s,i){
            if(!s||!s.length)return null;
            var q=engines.adaptiveQueue.inspect(r,i);
            return {start:s.start,length:s.length,entrance:s.entrance,exit:s.exit,queue:q?q.chain.length:null,queueTime:s.queueTime};
        });
        // Preserve the station indices, but remove the unused trailing native slots.
        while(stations.length&&stations[stations.length-1]===null)stations.pop();
        var track=engines.nativeTrackReader.canonical(j),counts=engines.trackControls.countTypes(j.steps.map(function(t){return t.type;}));
        var controls=j.steps.filter(function(t){return engines.trackControls.control(t.type);}).map(function(t){return [t.x*32,t.y*32,t.z,t.dir,t.type,t.brakeSpeed];});
        var result={ride:r.name,rideType:r.type,object:r.object&&r.object.identifier||'',mode:r.mode,rating:rv,station:stations,track:track,openTrack:j.openTrack,pieces:j.steps.length,brakes:counts.brakes,blockBrakes:counts.blockBrakes,boosters:counts.boosters,controlSettings:controls,
            measurement:r.status==='open'?'open':'test',capacity:engines.adaptiveQueue.seats(r),popularity:r.popularity,reliability:r.reliability,rideTime:r.rideTime,customers:r.totalCustomers};
        if(learn){
            var d=engines.nativeTrackReader.design(j,r),info=engines.playerTrackObserver.info(r.id),source=pending[r.id]?'player':state.ownedRides[r.id]?'ai-native':info.source;
            if(d)engines.globalMemory.record(r.type,d,rv,{source:source,underground:j.under>0});
        }
        return result;
    }
    function sameTrack(a,b){return !!a&&!!b&&a.track===b.track&&a.mode===b.mode&&JSON.stringify(a.controlSettings||[])===JSON.stringify(b.controlSettings||[]);}
    function remember(r,v){
        if(!v)return false;
        var old=baselines[r.id],key=stable(r);
        if(old&&old.stable===key&&old.date===r.buildDate&&sameTrack(old.view,v)&&old.view.rating.join(':')===v.rating.join(':')&&old.view.measurement===v.measurement)return true;
        baselines[r.id]={stable:key,date:r.buildDate,tick:date.ticksElapsed,view:v};
        var ids=Object.keys(baselines).sort(function(a,b){return baselines[b].tick-baselines[a].tick;});
        ids.slice(24).forEach(function(k){delete baselines[k];});
        return persist();
    }
    function baseline(r){
        var b=baselines[r.id];return b&&b.stable===stable(r)&&b.date===r.buildDate?b.view:null;
    }
    function resolve(e){
        var a=e.args||{};
        if(Number.isInteger(a.ride))return engines.assetOwnership.findRide(a.ride);
        if(e.action==='trackremove'||e.action==='tracksetbrakespeed'||e.action==='footpathremove'){
            if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||!engines.mapSurvey.inside(Math.floor(a.x/32),Math.floor(a.y/32)))return null;
            var es=map.getTile(Math.floor(a.x/32),Math.floor(a.y/32)).elements.filter(function(t){return !t.isGhost&&t.baseZ===a.z&&(e.action==='footpathremove'?t.type==='footpath'&&t.isQueue:t.type==='track'&&(a.direction===undefined||t.direction===a.direction)&&(a.trackType===undefined||t.trackType===a.trackType||engines.trackLibrary.stationPiece(t.trackType)&&engines.trackLibrary.stationPiece(a.trackType)))&&Number.isInteger(t.ride);});
            if(es.length===1)return engines.assetOwnership.findRide(es[0].ride);
        }
        if(e.action==='footpathplace'){
            var hits={};
            for(var d=0;d<4;d++){
                var p=engines.coordinates.add({x:a.x/32,y:a.y/32},d);
                if(!engines.mapSurvey.inside(p.x,p.y))continue;
                map.getTile(p.x,p.y).elements.forEach(function(t){if(!t.isGhost&&t.baseZ===a.z&&(t.type==='footpath'&&t.isQueue||t.type==='entrance')&&Number.isInteger(t.ride))hits[t.ride]=true;});
            }
            var ids=Object.keys(hits);if(ids.length===1)return engines.assetOwnership.findRide(Number(ids[0]));
        }
        return null;
    }
    function relevant(a){return ['trackplace','trackremove','tracksetbrakespeed','ridesetsetting','rideentranceexitplace','rideentranceexitremove','footpathplace','footpathremove'].indexOf(a)>=0;}
    function key(e){return e.action+':'+JSON.stringify(e.args||{});}
    function usable(e){return !!e&&e.isClientOnly!==true&&engines.actionGateway.validResult(e.result);}
    function before(e){
        if(!enabled()||!usable(e))return;
        try{
            load();
            // The player can close immediately after a native test. Snapshot
            // while the completed native result still exists (before closure).
            if(e.action==='ridesetstatus'&&e.args&&e.args.status===0){
                var live=resolve(e);
                if(live&&engines.learningAccess.playerAction(live)&&['open','testing'].indexOf(live.status)>=0&&engines.nativeTrackReader.freshMeasurement(live)){
                    if(pending[live.id])complete(live,true);
                    else remember(live,view(live,true));
                }
                return;
            }
            if(!relevant(e.action))return;
            var r=resolve(e);if(!r||!engines.learningAccess.playerAction(r))return;
            var k=key(e),p=pending[r.id],cached=baseline(r),rv=engines.rideQuality.rating(r);
            var b=p&&p.stable===stable(r)?p.before:cached&&(!rv||cached.rating.join(':')===rv.join(':'))?cached:view(r,false)||cached;
            if(!b)return;
            if(Object.keys(queries).length>32)queries={};
            queries[k]={id:r.id,stable:stable(r),before:b,tick:date.ticksElapsed};
        }catch(e){}
    }
    function after(e){
        if(!enabled()||!usable(e))return;
        try{
            load();
            if(e.action==='ridedemolish'||e.action==='ridecreate'){
                var id=e.action==='ridecreate'?e.result.ride:e.args&&e.args.ride;
                if(Number.isInteger(id)){delete baselines[id];delete pending[id];delete rated[id];persist();}
                return;
            }
            if(!relevant(e.action))return;
            var k=key(e),q=queries[k];delete queries[k];if(!q||date.ticksElapsed-q.tick>128)return;
            var r=engines.assetOwnership.findRide(q.id);if(!r||!engines.learningAccess.playerAction(r)||stable(r)!==q.stable)return;
            var p=pending[r.id];
            if(!p||p.stable!==q.stable)p=pending[r.id]={stable:q.stable,before:q.before,changes:[],count:0};
            p.last=date.ticksElapsed;p.fresh=false;p.sawUntested=!engines.nativeTrackReader.freshMeasurement(r);p.lastAction=e.action;p.count++;
            delete rated[r.id];
            if(p.changes.indexOf(e.action)<0)p.changes.push(e.action);
            persist();
        }catch(e){}
    }
    function rating(e){
        if(!enabled()||!e)return;
        var target=engines.assetOwnership.findRide(e.rideId);if(!target||!engines.learningAccess.playerAction(target))return;
        load();var p=pending[e.rideId];
        if(p){p.fresh=true;persist();}
        else {var r=engines.assetOwnership.findRide(e.rideId);if(r&&r.status==='testing'&&!state.ownedRides[r.id])rated[e.rideId]=date.ticksElapsed;}
    }
    function qualifyingStation(l){return !!(l.stationChanged&&(l.brakesAdded>0||l.blockBrakesAdded>0)&&l.verifiedFreshRatings&&!engines.rideQuality.extreme(l.after.rating));}
    function accountRoles(stats,l){
        if(l.brakesAdded>0)stats.brakeExamples=(stats.brakeExamples||0)+1;
        if(l.blockBrakesAdded>0)stats.blockBrakeExamples=(stats.blockBrakeExamples||0)+1;
        if(l.boostersAdded>0)stats.boosterExamples=(stats.boosterExamples||0)+1;
    }
    function database(){
        if(globalCache)return globalCache;
        var v=context.sharedStorage.get(GLOBAL);
        if(v==null)v={schema:1,classificationVersion:2,lessons:[],byType:{}};
        if(v.schema!==1||!Array.isArray(v.lessons))throw new Error('Unknown renovation schema');
        if(!v.byType)v.byType={};
        if(v.classificationVersion!==2){
            var corrected=JSON.parse(JSON.stringify(v));
            // Preserve all cumulative counts, including aged-out records. Rebuild
            // only the role-specific contributions we can prove from retained geometry.
            corrected.lessons.forEach(function(l){
                var old=!!(l.stationChanged&&l.brakesAdded>0&&l.verifiedFreshRatings&&!engines.rideQuality.extreme(l.after.rating));
                if(!engines.trackControls.enrichLesson(l))return;
                var type=String(l.after.rideType),stats=corrected.byType[type]||(corrected.byType[type]={count:0,queueCount:0,queueSum:0,stationExamples:0});
                stats.stationExamples=Math.max(0,(stats.stationExamples||0)-(old?1:0)+(qualifyingStation(l)?1:0));
                accountRoles(stats,l);
            });
            corrected.classificationVersion=2;
            if(enabled()){context.sharedStorage.set(GLOBAL,corrected);v=corrected;}
            else return corrected; // no write through disabled/analysis-only mode
        }
        globalCache=v;return v;
    }
    function queueDelta(before,after){
        var n=0,known=false;
        before.station.forEach(function(s,i){var a=after.station[i];if(s&&a&&s.queue!==null&&a.queue!==null){known=true;n+=a.queue-s.queue;}});
        return known?n:null;
    }
    function stationKey(v){
        var s=v.station.map(function(r){return r&&[r.start,r.length,r.entrance,r.exit];});
        while(s.length&&s[s.length-1]===null)s.pop();return JSON.stringify(s);
    }
    function complete(r,closing){
        var id=r.id,p=pending[id];if(!p)return false;
        if(!engines.nativeTrackReader.freshMeasurement(r))p.sawUntested=true;
        if(['open','testing'].indexOf(r.status)<0||!engines.nativeTrackReader.freshMeasurement(r)||(!closing&&date.ticksElapsed-p.last<64))return false;
        var b=p.before,a=view(r,false);if(!a)return false;
        var delta=queueDelta(b,a),geometry=b.track!==a.track,stationChanged=stationKey(b)!==stationKey(a),modeChanged=b.mode!==a.mode;
        var controlChanged=Array.isArray(b.controlSettings)&&JSON.stringify(b.controlSettings)!==JSON.stringify(a.controlSettings);
        if(!geometry&&!stationChanged&&!delta&&!modeChanged&&!controlChanged){delete pending[id];remember(r,a);persist();return true;}
        if((geometry||stationChanged||modeChanged||controlChanged)&&!p.fresh&&!(p.sawUntested&&engines.incidentRecovery.flag(r,1)))return false;
        var row={schema:1,source:'player',before:b,after:a,changes:p.changes,count:p.count,ratingDelta:a.rating.map(function(v,i){return v-b.rating[i];}),stationChanged:stationChanged,queueDelta:delta,verifiedFreshRatings:!!(p.fresh||p.sawUntested),measurement:a.measurement,tick:date.ticksElapsed};
        if(!engines.trackControls.enrichLesson(row))return false;
        var db=database(),list=db.lessons,hash=JSON.stringify([p.stable,p.last,b.track,a.track,delta,b.mode,a.mode,b.controlSettings,a.controlSettings]);
        if(!list.some(function(l){return l.key===hash;})){
            var updated=JSON.parse(JSON.stringify(db)),type=String(a.rideType),stats=updated.byType[type]||(updated.byType[type]={count:0,queueCount:0,queueSum:0,stationExamples:0});
            stats.count++;
            if(delta>0&&a.rating[0]>=b.rating[0]&&a.rating[1]<=1300&&a.rating[2]<=1300){stats.queueCount++;stats.queueSum+=delta;}
            if(qualifyingStation(row))stats.stationExamples++;
            accountRoles(stats,row);row.key=hash;updated.lessons.push(row);updated.lessons=updated.lessons.slice(-80);
            context.sharedStorage.set(GLOBAL,updated);globalCache=updated;
        }
        // A rated before/after pair may be closed by the player before the
        // slower ordinary track observer has had time to scan it.
        view(r,true);
        delete pending[id];remember(r,a);persist();
        engines.roundMonitor.log('Learned player renovation: '+a.ride+' | E/I/N delta '+row.ratingDelta.join('/')+' | brakes '+row.brakesAdded+' | block '+row.blockBrakesAdded+' | boosters '+row.boostersAdded+' | '+a.measurement);
        return true;
    }
    function pump(){
        if(!enabled())return;
        try{
            load();
            var ids=Object.keys(pending);
            if(ids.length){
                var id=ids[(cursor++)%ids.length],p=pending[id],r=engines.assetOwnership.findRide(Number(id));
                if(!r||stable(r)!==p.stable){delete pending[id];persist();}
                else if(!engines.learningAccess.blocked(r))complete(r,false);
            }
            var measured=Object.keys(rated);
            if(measured.length){
                var n=measured[0],live=engines.assetOwnership.findRide(Number(n));
                if(live&&engines.learningAccess.blocked(live))return;
                delete rated[n];
                if(live&&!pending[n]&&['open','testing'].indexOf(live.status)>=0&&engines.nativeTrackReader.freshMeasurement(live))remember(live,view(live,true));
            }
        }catch(e){}
    }
    function clearPending(){reset();if(!state.dry&&engines.lifecycle.supported()){loaded=true;persist();}}
    function onStartup(){if(!enabled())return;try{database();}catch(e){engines.roundMonitor.log('Renovation knowledge migration deferred: '+String(e));}}
    function summary(){if(!enabled())return '';try{load();var db=database(),n=Object.keys(db.byType).reduce(function(t,k){return t+(db.byType[k].count||0);},0)||db.lessons.length,p=Object.keys(pending).length;return n||p?'Renovation learning: '+n+' verified comparisons | '+p+' pending':'';}catch(e){return 'Renovation learning storage unavailable';}}
    function queueBias(type){
        if(!state.globalLearning||!state.renovationLearning)return 0;
        try{var stats=database().byType[String(type)];return stats&&stats.queueCount?Math.min(3,Math.round(stats.queueSum/stats.queueCount)):0;}catch(e){return 0;}
    }
    function stationEvidence(type){if(!state.globalLearning||!state.renovationLearning)return 0;try{var s=database().byType[String(type)];return s?s.stationExamples||0:0;}catch(e){return 0;}}
    return Object.freeze({clearPending:clearPending,reset:reset,before:before,after:after,rating:rating,pump:pump,onStartup:onStartup,summary:summary,queueBias:queueBias,stationEvidence:stationEvidence});
}
