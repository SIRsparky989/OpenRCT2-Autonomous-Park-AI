/* Passive native geometry observer. Scenario and human assets are ALWAYS read-only.
 * Uses the same map.getTrackIterator/position/segment contract as verifyCircuit.
 * One short slice at a time; no player asset is registered as AI-owned.
 */
function createTrackObserverMotor(engines, registerInitializer) {
    "use strict";
    var state, generation=-1, cursor=0, job=null, seen={}, lastStart=-9999, observed=0, unsupported='';
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function reset(){generation=state.generation;cursor=0;job=null;seen={};lastStart=-9999;observed=0;unsupported='';}
    function posKey(p){return p.x+','+p.y+','+p.z+','+p.direction;}
    function getRating(r){
        var rv=engines.rideQuality.rating(r);
        return rv && rv[0]>0 && rv[1]>0 ? rv:null;
    }

    function start(r,info,rv){
        try{
            var traversal=engines.nativeTrackReader.begin(r);
            if(!traversal)return false;
            job={id:r.id,type:r.type,mode:r.mode,buildDate:r.buildDate,traversal:traversal,steps:[],
                revision:info.revision,source:state.ownedRides[r.id]?'ai-native':info.source,rv:rv,under:0,generation:state.generation};
            return true;
        }catch(e){return false;}
    }
    function finish(failed){
        var j=job;job=null;if(!j)return;
        var r=engines.assetOwnership.findRide(j.id), rv=r&&getRating(r), info=engines.playerTrackObserver.info(j.id);
        seen[j.id]={next:date.ticksElapsed+(failed?256:1024),revision:j.revision,rating:rv?rv.join(':'):'',buildDate:j.buildDate};
        if(failed||!r||engines.learningAccess.blocked(r)||engines.incidentRecovery.holds(j.id)||!engines.nativeTrackReader.freshMeasurement(r)||r.mode!==j.mode||!rv||rv.join(':')!==j.rv.join(':')||r.buildDate!==j.buildDate||
            info.revision!==j.revision||state.incomplete===j.id||['open','testing'].indexOf(r.status)<0||j.steps.length<(j.traversal.openTrack?2:8))return;
        var d=engines.nativeTrackReader.design(j.traversal,r);
        if(!d)return;
        if(!state.observeTracks){
            if(state.liveTelemetry&&j.source==='ai-native'&&engines.assetOwnership.stillOwned(state.ownedRides[j.id],r))engines.liveRideObserver.commit(r,d,rv,j.source);
            return;
        }
        engines.liveRideObserver.commit(r,d,rv,j.source);
        engines.intelligenceEvidence.observe(r,d,j.steps,j.source);
        if(j.source==='ai-native')engines.learningTrace.result(state.ownedRides[j.id],d,rv,false);
        if(engines.globalMemory.record(j.type,d,rv,{source:j.source,underground:j.under>0})){
            observed++;
            engines.roundMonitor.log('TRACK LEARN '+j.source+' #'+j.id+' | '+j.steps.length+' pieces | E/I/N '+rv.join('/')+' | underground pieces '+j.under);
        }
    }

    function pump(){
        if((!state.observeTracks&&!state.liveTelemetry)||!state.globalLearning||state.dry||!engines.lifecycle.supported()||context.paused)return;
        if(generation!==state.generation)reset();
        engines.parkStorage.restorePark();
        if(typeof map.getTrackIterator!=='function'){unsupported='iterator unavailable';return;}
        engines.playerTrackObserver.snapshot();
        try{
            if(!job){
                if(date.ticksElapsed-lastStart<32)return;
                lastStart=date.ticksElapsed;
                var rides=map.rides,n=rides.length;
                for(var i=0;i<Math.min(n,8);i++){
                    var r=rides[cursor++%n],kind=engines.inventory.catalogKind(r.type),info=engines.playerTrackObserver.info(r.id),prior=seen[r.id];
                    if(!state.observeTracks&&(!state.ownedRides[r.id]||!engines.liveRideObserver.hasPending(r.id)))continue;
                    if(!kind||kind.cat!=='rollercoaster'||engines.learningAccess.blocked(r)||state.incomplete===r.id||engines.incidentRecovery.holds(r.id)||
                        ['open','testing'].indexOf(r.status)<0||date.ticksElapsed-info.tick<160)continue;
                    var rv=getRating(r);
                    if(!rv||!engines.nativeTrackReader.freshMeasurement(r))continue;
                    if(!engines.liveRideObserver.hasPending(r.id)&&prior&&prior.revision===info.revision&&prior.buildDate===r.buildDate&&prior.rating===rv.join(':')&&date.ticksElapsed<prior.next)continue;
                    if(start(r,info,rv))break;
                    seen[r.id]={next:date.ticksElapsed+256,revision:info.revision,rating:rv.join(':'),buildDate:r.buildDate};
                }
                if(!job)return;
            }
            var ride=engines.assetOwnership.findRide(job.id);
            if(!ride||engines.learningAccess.blocked(ride)||ride.type!==job.type||ride.mode!==job.mode||ride.buildDate!==job.buildDate||
                engines.playerTrackObserver.info(job.id).revision!==job.revision){finish(true);return;}
            var deadline=Date.now()+3;
            for(var k=0;k<12 && (k===0||Date.now()<deadline);k++){
                engines.nativeTrackReader.advance(job.traversal,ride);
                if(job.traversal.done){job.steps=job.traversal.steps;job.under=job.traversal.under;finish(job.traversal.failed);return;}
            }
        }catch(e){if(job)finish(true);unsupported=String(e);}
    }
    function summary(){return 'Track observer: '+observed+' new measured layouts'+(job?' | scanning #'+job.id+' ('+(job.traversal.front.length+job.traversal.rear.length)+' pieces)':'')+(unsupported?' | '+unsupported:'');}
    return Object.freeze({reset:reset,pump:pump,summary:summary});
}
