/* v0.33.0: independent read-only management proposal lanes.
 * A proposal is not permission to change the park. Recalculate before dispatch;
 * only the central native executor may own a transaction. No worker threads. */
function createEngineCoordinatorMotor(engines,registerInitializer){
    "use strict";
    var state,epoch=-1,generation=-1,lanes={},observations={},serial=0,lastLane='',lastTick=-1,building={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function sync(){
        if(epoch!==state.epoch||generation!==state.generation||date.ticksElapsed<lastTick){
            epoch=state.epoch;generation=state.generation;lanes={};observations={};serial=0;lastLane='';building={};
        }
        lastTick=date.ticksElapsed;
    }
    function specifications(){
        return [
            {id:'research',period:32,enabled:state.autonomous&&state.research,plan:function(s){return engines.research.researchPlan(s);},score:function(p){return p.basicResearch?285:p.score||215;}},
            {id:'basic',period:32,enabled:engines.moduleSettings.autoBuild(),plan:function(s){return engines.basicFacilityPlanner.plan(s);},score:function(p){return Math.max(290,p.score||0);}},
            {id:'pricing',period:32,enabled:engines.moduleSettings.pricingEnabled(),plan:function(s){return engines.pricing.pricePlan(s);},score:function(){return engines.scenario.ratingRisk()===2?310:175;}},
            {id:'staff',period:64,enabled:state.autonomous&&state.staffing,plan:function(s){return engines.staffing.staffingPlan(s);},score:function(){return engines.scenario.ratingRisk()===2?310:210;}},
            {id:'finance',period:64,enabled:state.finance&&engines.moduleSettings.autoLoans(),plan:function(s){return engines.loanRepayment.financePlan(s);},score:function(){return 280;}},
            {id:'park',period:32,enabled:state.autonomous&&state.parkControl,plan:function(s){return engines.parkControl.parkPlan(s);},score:function(){return 270;}},
            {id:'marketing',period:128,enabled:state.marketing,plan:function(s){return engines.marketing.marketingPlan(s);},score:function(p){return p.score||190;}}
        ];
    }
    function allowed(p){
        if(p&&p.basicFacility&&p.construction&&p.kind&&!p.kind.flat&&!p.kind.tracked&&[28,30,36].indexOf(p.kind.type)>=0)return true;
        return !!(p&&(p.pricing||p.marketing||['parksetresearchfunding','parksetloan','parksetparameter','staffhire','stafffire','staffsetpatrolarea'].indexOf(p.action)>=0)&&
            !p.construction&&!p.expansion&&!p.landPurchase&&!p.preparation&&!p.maintenance&&!p.recovery&&!p.queueResize&&!p.preventive);
    }
    function readyToObserve(){
        return engines.lifecycle.supported()&&!context.paused&&!state.dry;
    }
    function observe(){
        sync();if(!readyToObserve())return;
        // A bounded sample refresh is safe during an in-flight native action.
        // Measurements are read-only and partial maps are not validation evidence.
        var now=date.ticksElapsed, tasks=[
            {id:'heatmap',on:state.parkHeatmap,period:128,read:function(){engines.parkHeatmap.survey();}},
            {id:'guests',on:state.guestStatistics,period:128,read:function(){engines.guestStatistics.survey();}},
            {id:'throughput',on:state.throughputAnalysis,period:128,read:function(){engines.throughputAnalysis.pump();}},
            {id:'needs',on:state.guestAwareness,period:96,read:function(){engines.guestAwareness.survey(engines.parkAnalysis.analyse());}}
        ];
        tasks=tasks.filter(function(t){return t.on&&(!observations[t.id]||now>=observations[t.id].next);});
        tasks.sort(function(a,b){
            return (observations[a.id]?observations[a.id].next:-1)-(observations[b.id]?observations[b.id].next:-1);
        });
        if(!tasks.length)return;
        var t=tasks[0];observations[t.id]={next:now+t.period,tick:now};
        try{t.read();}catch(e){engines.roundMonitor.log('Observer '+t.id+': '+String(e));}
    }
    function evaluate(spec,s){
        var priorTrace=state.trace,priorBuild=state.buildNote,priorBudget=state.budgetNote;
        state.trace=[];
        try{
            var plan=spec.plan(s);
            return allowed(plan)?{lane:spec.id,plan:plan,score:spec.score(plan),trace:state.trace.slice(),tick:date.ticksElapsed}:null;
        }catch(e){engines.roundMonitor.log('Management '+spec.id+': '+String(e));return null;}
        finally{state.trace=priorTrace;state.buildNote=priorBuild;state.budgetNote=priorBudget;}
    }
    function poll(){
        sync();if(!state.running||!readyToObserve()||engines.trainingAcademy.active())return;
        var now=date.ticksElapsed,specs=specifications();
        specs.forEach(function(a){if(!a.enabled)delete lanes[a.id];});
        var due=specs.filter(function(a){return a.enabled&&(!lanes[a.id]||now>=lanes[a.id].next);});
        // Earliest due work first, rotating ties after completion. No lane needs
        // another lane to finish. Cadences limit reads, never construction eligibility.
        due.sort(function(a,b){return (lanes[a.id]?lanes[a.id].next:-1)-(lanes[b.id]?lanes[b.id].next:-1);});
        if(!due.length)return;
        var a=due[0],s=engines.parkAnalysis.analyse(),prior=lanes[a.id],entry=evaluate(a,s);
        if(entry)entry.since=prior&&prior.entry?prior.entry.since:now;
        lanes[a.id]={next:now+a.period,entry:entry,tick:now};
    }
    function take(){
        sync();if(!state.running||!readyToObserve()||engines.trainingAcademy.active())return null;
        var now=date.ticksElapsed,specs=specifications(),ranks=[];
        specs.forEach(function(a){
            var lane=lanes[a.id];
            if(a.enabled&&lane&&lane.entry)ranks.push({spec:a,value:lane.entry.score+Math.min(90,Math.max(0,now-lane.entry.since)/Math.max(1,a.period)*8)});
        });
        ranks.sort(function(a,b){return b.value-a.value;});
        // At most one successful handoff. Every candidate is recomputed using
        // a current park snapshot; the executor still performs native queries.
        for(var i=0;i<ranks.length;i++){
            var a=ranks[i].spec,latest=evaluate(a,engines.parkAnalysis.analyse());
            lanes[a.id]={next:now+a.period,entry:null,tick:now};
            if(latest&&latest.plan.basicFacility){
                latest.plan=refreshBuild(latest.plan,engines.parkAnalysis.analyse());
                if(!latest.plan)continue;
            }
            if(latest)return latest;
        }
        return null;
    }
    // One fully evaluated local proposal can survive an unrelated management
    // decision. Network and land jobs retain their existing separate mailboxes.
    // Always use present ownership, inventory, quality and financial limits.
    function publishBuild(plan){
        sync();if(!state.running||state.dry||!plan||!plan.construction||plan.expansionProject||!plan.kind||!plan.args||!plan.key)return;
        building[plan.kind.type]=Object.assign({},plan);
    }
    function refreshBuild(plan,s){
        if(!plan||!plan.construction||!plan.kind||!plan.args||!plan.site||!engines.moduleSettings.autoBuild()&&plan.kind.type!==45)return null;
        var k=plan.kind;
        if(plan.basicFacility&&!engines.researchIntelligence.basics().rows.some(function(a){return a.type===k.type&&a.buildMissing;}))return null;
        var cash=engines.reserves.projectBudget(s),
            cost=Number.isFinite(plan.estimatedCost)?plan.estimatedCost:engines.constructionCosts.estimate(k,plan.site.design,plan.site,plan.z)+plan.site.paths.length*120,
            funding=engines.projectCredit.projectFunding(engines.projectCredit.loanPlanning(s,cash),cost),
            inv=engines.inventory.researchedRides(true)||[];
        if(!funding||!engines.rideDemand.catalogBuildable(k,funding.budget,{allowed:true})||
            !inv.some(function(it){return it.rideType===k.type&&it.object===plan.args.rideObject;})||
            !engines.rideDemand.liveTypeAllowed(k,funding.budget)||state.blocked[plan.key]>state.cycles||
            !k.flat&&map.rides.filter(function(r){return r.type===k.type;}).length>=engines.rideDemand.rideTypeTarget(k,s,funding.budget,map.rides)||
            !engines.investmentDecision.liveOwned(plan,funding.budget))return null;
        return Object.assign({},plan,{budget:funding.budget,finance:funding.finance,fundingRank:funding.rank,estimatedCost:cost});
    }
    function readyBuild(s){
        sync();if(!state.running||state.dry||state.expansionProject)return null;
        var keys=Object.keys(building);if(!keys.length)return null;
        // An essential newly invented facility gets its own priority pass.
        var needs=engines.researchIntelligence.basics().rows.filter(function(a){return a.buildMissing;});
        var options=keys.map(function(k){return building[k];}).filter(function(p){return !needs.length||needs.some(function(a){return a.type===p.kind.type;});});
        var budget=engines.projectCredit.loanPlanning(s,engines.reserves.projectBudget(s)).budget;
        // Compare scored proposals first, then validate the winner. If it has
        // become stale, remove only that proposal and try the next actual one.
        while(options.length){
            var best=engines.investmentDecision.choose(options,budget,s,false);
            if(!best)return null;
            var fresh=refreshBuild(best,s);
            if(fresh)return fresh;
            delete building[best.kind.type];
            options=options.filter(function(p){return p!==best;});
        }
        return null;
    }
    function consumeBuild(p){
        sync();if(p&&p.construction&&p.kind&&building[p.kind.type]&&building[p.kind.type].key===p.key)delete building[p.kind.type];
    }
    function dispatched(id){sync();serial++;lastLane=String(id||'management');if(lanes[id])lanes[id].entry=null;}
    function revision(){sync();return serial;}
    function status(){
        sync();var ready=Object.keys(lanes).filter(function(k){return !!lanes[k].entry;});
        return 'Services: '+(ready.length?'ready '+ready.join('/'):'monitoring')+(lastLane?' | last '+lastLane:'')+(Object.keys(building).length?' | '+Object.keys(building).length+' build ready':'');
    }
    function observationTick(id){sync();return observations[id]?observations[id].tick:null;}
    return Object.freeze({observe:observe,poll:poll,take:take,allowed:allowed,dispatched:dispatched,revision:revision,status:status,observationTick:observationTick,publishBuild:publishBuild,readyBuild:readyBuild,consumeBuild:consumeBuild,refreshBuild:refreshBuild});
}
