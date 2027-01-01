/* Autonomous Park AI v0.22.12 – cooperative background land search and ready-plan mailbox. */
function createLandSearchStateMotor(engines, registerInitializer) {
    "use strict";
    var state, pending, ready, retryAt, lastNote, rotation=0, lastStrategicFailed=false, parkedConcrete=null, parkedStrategic=null, lastConcreteFailed=false;
    registerInitializer(7.5,function(){state=engines.parkState.state;pending=null;ready=null;retryAt=0;lastNote='';});
    function live(s){return !!(s && s.epoch===state.epoch && s.generation===state.generation && s.profileIndex===state.profile && state.landExpansion && s.width===map.size.x && s.height===map.size.y);}
    function resetSearch(){pending=null;ready=null;retryAt=0;lastNote='';lastStrategicFailed=false;parkedConcrete=null;parkedStrategic=null;lastConcreteFailed=false;}
    function checkpoint(items,roots,profile,concreteOnly){
        if(!state.dry && live(pending)&&pending.concreteOnly===(concreteOnly!==false))return pending;
        var s={epoch:state.epoch,generation:state.generation,profileIndex:state.profile,width:map.size.x,height:map.size.y,items:items.slice(rotation%items.length).concat(items.slice(0,rotation%items.length)),roots:roots.slice(rotation%roots.length).concat(roots.slice(0,rotation%roots.length)).map(function(r){return {x:r.x,y:r.y,z:r.z};}),profile:profile,concreteOnly:concreteOnly!==false,work:engines.workScheduler.startWork(),startedCycle:state.cycles,slices:0};
        if(!state.dry)pending=s;
        return s;
    }
    function finish(s){if(pending===s){
        pending=live(parkedConcrete)?parkedConcrete:live(parkedStrategic)?parkedStrategic:null;
        parkedConcrete=null;parkedStrategic=null;
    }}
    function inProgress(){return !state.dry&&live(pending);}
    function advance(s,budget,snapshot){
        s.slices++;
        var result=engines.workScheduler.resumeWork(s.work,'park boundary planning',function(){return engines.landPurchasePlanner.landPurchasePlan(s.items,s.roots,s.profile,budget,snapshot,s.concreteOnly,s.strategicInvestment);});
        if(result.done)finish(s);
        return result;
    }
    function enabled(){return state.running&&!state.dry&&!context.paused&&engines.acquisitionAvailability.allowed()&&engines.moduleSettings.autoBuild();}
    function prune(){
        if(pending&&(!live(pending)||!engines.acquisitionAvailability.allowed()))pending=null;
        if(ready&&(!live(ready)||!engines.acquisitionAvailability.allowed()))ready=null;
        if(parkedConcrete&&(!live(parkedConcrete)||!engines.acquisitionAvailability.allowed()))parkedConcrete=null;
        if(parkedStrategic&&(!live(parkedStrategic)||!engines.acquisitionAvailability.allowed()))parkedStrategic=null;
    }
    function enqueue(items,roots,profile,budget,snapshot,concreteOnly,strategicInvestment,concreteAvailable){
        prune();
        if(!enabled()||ready||state.expansionProject||engines.districtAcquisition.hasPending()||date.ticksElapsed<Math.max(retryAt,state.landRetryUntil)||!items.length||!roots.length)return false;
        var concreteCoaster=concreteOnly!==false&&items.some(function(it){return it.kind.cat==='rollercoaster'&&it.design&&engines.investmentDecision.eligible(it,budget);});
        if(pending&&pending.strategicInvestment){
            var purpose=pending.items[0]&&pending.items[0].kind.cat;
            var exact=concreteOnly!==false&&items.some(function(it){return it.kind.cat===purpose&&engines.investmentDecision.eligible(it,budget);});
            if(!exact||lastConcreteFailed)return true;
            parkedStrategic=pending;pending=null;
        }
        // Never interrupt a concrete investment merely because generic land
        // might become available. Speculation is useful only without an exact
        // candidate or after the exact lane has completed a negative search.
        if(strategicInvestment&&concreteAvailable&&!lastConcreteFailed)return false;
        if(strategicInvestment&&lastStrategicFailed&&(concreteAvailable||pending))return false;
        if(strategicInvestment&&pending&&pending.scheduled){
            if(pending.items.some(function(it){return it.kind.cat===items[0].kind.cat&&engines.investmentDecision.eligible(it,budget);})&&!lastConcreteFailed)return false;
            parkedConcrete=pending;pending=null;
        }
        // Preserve the actual target ordering for a new coaster opportunity.
        if(concreteCoaster&&!lastConcreteFailed&&(engines.coasterMix.advice(snapshot).due||engines.scenario.scenarioStrategy(snapshot).valueUrgent)){
            // Search actual coaster projects across the roots before falling
            // through to a flat at the first root. Other planners still have
            // access to all types; after negative completion this lane reopens.
            items=items.filter(function(it){return it.kind.cat==='rollercoaster'&&it.design;});
        }
        // A newly available concrete type can refresh a stale demand. Compare
        // identities rather than waiting for a number of failed searches.
        if(pending&&concreteOnly!==false&&((!pending.items.some(function(it){return engines.investmentDecision.eligible(it,budget);})&&items.some(function(it){return engines.investmentDecision.eligible(it,budget);}))||(!pending.items.some(function(it){return it.kind.cat==='rollercoaster'&&it.design;})&&items.some(function(it){return it.kind.cat==='rollercoaster'&&it.design&&engines.investmentDecision.eligible(it,budget); })))){
            pending=null;rotation+=1;lastNote='replanned for newly eligible attraction';
        }
        var job=checkpoint(items,roots,profile,concreteOnly);
        job.scheduled=true;job.concreteOnly=concreteOnly!==false;job.snapshot=snapshot;job.budget=budget;job.strategicInvestment=!!strategicInvestment;
        return true;
    }
    function backgroundPending(){return enabled()&&!ready&&live(pending)&&pending.scheduled&&!state.expansionProject&&!engines.districtAcquisition.hasPending();}
    function hasReady(){return !state.dry&&engines.acquisitionAvailability.allowed()&&live(ready);}
    function status(){
        if(!enabled())return '';
        if(hasReady())return 'Land BG: '+(lastNote==='ready; waiting for cash'?'ready; waiting for cash':'ready')+' | '+ready.plan.label;
        if(backgroundPending())return 'Land BG: '+(pending.strategicInvestment?'strategic district':'searching')+' | '+pending.slices+' slices';
        if(date.ticksElapsed<retryAt&&lastNote)return 'Land BG: '+lastNote;
        return '';
    }
    function pump(){
        prune();
        if(!backgroundPending()||engines.workScheduler.buildContinuation||engines.workScheduler.planningWork)return;
        var job=pending, snapshot=state.snapshot||job.snapshot, trace=state.trace, note=state.buildNote,
            tiles=engines.mapSurvey.tileCache, preview=engines.mapSurvey.landPreview, design=engines.designCache.activeDesign,
            connections=engines.rideAccess.connectionCache, growth=engines.corridorState.growthNote, phase=engines.workScheduler.perf.phase;
        // A separate READ-ONLY cooperative job. Never own the foreground continuation
        // or expose virtual ownership, memoized tile wrappers, trace or active design to it.
        state.trace=[];engines.mapSurvey.tileCache={};engines.mapSurvey.landPreview=null;
        engines.designCache.activeDesign=null;engines.rideAccess.connectionCache={};
        try{
            var budget=engines.reserves.projectBudget(snapshot);
            var result=advance(job,budget,snapshot);
            if(result.done&&result.value){
                ready=job;ready.plan=result.value;ready.plan.backgroundLand=true;
                if(!job.strategicInvestment){lastStrategicFailed=false;lastConcreteFailed=false;}lastNote='ready';engines.districtAcquisition.report('ready',ready.plan.label);
                engines.roundMonitor.log('Land background ready: '+ready.plan.label);
            }else if(result.done){
                retryAt=date.ticksElapsed+Math.max(96,Math.min(480,64+job.slices));
                lastNote='no affordable connected plot; retry deferred';engines.districtAcquisition.report('no connected project',job.strategicInvestment?'strategic district':'concrete ride');lastStrategicFailed=!!job.strategicInvestment;if(!job.strategicInvestment)lastConcreteFailed=true;rotation++;
            }
        }catch(e){
            finish(job);retryAt=date.ticksElapsed+160;lastNote='search deferred after error';lastStrategicFailed=!!job.strategicInvestment;rotation++;engines.districtAcquisition.report('search error',String(e));
            engines.roundMonitor.log('Land background error: '+String(e));
        }finally{
            state.trace=trace;state.buildNote=note;engines.mapSurvey.tileCache=tiles;engines.mapSurvey.landPreview=preview;
            engines.designCache.activeDesign=design;engines.rideAccess.connectionCache=connections;engines.corridorState.growthNote=growth;
            engines.workScheduler.perf.phase=phase;
        }
    }
    // Compare on the central decision timeline. Keep a ready
    // candidate until the central decision actually dispatches a map-changing action.
    function readyPlan(snapshot,budget){
        prune();
        if(!enabled()||!hasReady()||state.expansionProject||engines.districtAcquisition.hasPending())return null;
        var p=ready.plan;
        if(p.steps.length&&engines.landNecessity.heldFor(p,ready.roots,budget,snapshot)){lastNote='deferred: verified owned alternative';if(p.project&&p.project.item&&p.project.site&&p.project.site.origin){ready=null;rotation++;retryAt=date.ticksElapsed+32;}return null;}
        p.ownedSpaceRoots=ready.roots.slice(0,8);
        if(date.ticksElapsed<state.landRetryUntil)return null;
        var fresh=engines.landPurchasePlanner.validateCandidate(p,snapshot,budget);
        if(fresh==='budget'){lastNote='ready; waiting for cash';return null;}
        if(fresh!=='ok'){
            ready=null;retryAt=date.ticksElapsed+96;lastNote='candidate changed; replan';engines.districtAcquisition.report('invalidated',p.label);
            state.trace.unshift('Land background candidate invalidated; no land bought');
            return null;
        }
        // Never allow an older, more generous budget to overwrite current limits.
        lastNote='ready';
        return Object.assign({},p,{budget:Math.min(p.budget,budget),landLimit:Math.min(p.landLimit,Math.max(0,budget-p.buildCost))});
    }
    return Object.freeze({checkpoint:checkpoint, finish:finish, inProgress:inProgress, advance:advance, resetSearch:resetSearch,
        enqueue:enqueue, backgroundPending:backgroundPending, pump:pump, hasReady:hasReady, readyPlan:readyPlan, status:status});
}
