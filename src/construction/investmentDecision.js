/* v0.32.0: compare concrete, independently validated park projects. No
 * placement-round thresholds or fixed purchase shares. Scores are estimates,
 * never permission to bypass native actions, ownership or finance reserves. */
function createInvestmentDecisionMotor(engines,registerInitializer){
    "use strict";
    var state,epoch=-1,generation=-1,owned={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function sync(){
        if(epoch!==state.epoch||generation!==state.generation){owned={};epoch=state.epoch;generation=state.generation;}
    }
    function itemOf(p){return p&&(p.decisionItem||p.project&&p.project.item||p.kind&&{kind:p.kind,design:p.site&&p.site.design,priority:p.priority,score:p.score});}
    function eligible(it,budget){
        return !!(it&&it.kind&&it.kind.flat&&(!it.kind.tracked||it.design)&&engines.buildVolume.growthEligible(it,budget)&&(!it.design||!engines.coasterEngineering.estimate(it.kind,it.design).reject));
    }
    function canExplore(items,budget){
        return state.landExpansion&&engines.moduleSettings.autoBuild()&&!state.expansionProject&&date.ticksElapsed>=state.landRetryUntil&&items.some(function(it){return eligible(it,budget);});
    }
    function evaluate(p,budget,s){
        var it=itemOf(p);if(!it||!it.kind)return null;
        var ep=p.project||{},site=p.site||ep.site||{},z=p.z===undefined?ep.z:p.z,
            route=p.route||ep.accessPlan&&ep.accessPlan.route||[],paths=site.paths||[],lots=p.landPurchase?p.steps||[]:[],
            reserve=Number.isFinite(p.estimatedCost)?p.estimatedCost:engines.constructionCosts.estimate(it.kind,it.design,site,z)+paths.length*120+(site.portals||(site.en?[site]:[])).length*400;
        if(!Number.isFinite(reserve)||reserve<0)return null;
        var infrastructure=engines.expansionProject.routeCost(route),
            changes=p.preparation?(p.steps||[]).length:0, moneyFree=!!(s&&s.noMoney)||park.getFlag('noMoney'),
            purchases=lots.reduce(function(n,t){return n+(moneyFree?0:engines.landGeometry.landCosts(t.setting));},0);
        if(!Number.isFinite(purchases)||purchases<0)return null;
        // Project reservation includes the corridor; do not charge it twice.
        var total=p.landPurchase?p.buildCost+purchases:p.networkExpansion?p.rideReserve+infrastructure:reserve+infrastructure+changes*500;
        if(!Number.isFinite(total)||total<0)return null;
        if(!moneyFree&&Number.isFinite(budget)&&total>budget&&!p.finance)return null;
        if(engines.districtStrategy.reserveConflict(it.kind,total,s,budget,it.priority))return null;
        var need=Number.isFinite(it.score)?it.score:0,priority=Number.isFinite(it.priority)?it.priority:0;
        var capital=moneyFree||!Number.isFinite(budget)?0:total/Math.max(1,budget);
        var complexity=Math.log(1+route.length+changes)*4;
        // Same benefit basis across strategies; capital and complexity are
        // marginal costs, not eligibility rules. Essential services stay urgent.
        var c=engines.scenario.scenarioStrategy(s), mechanics=engines.gameMechanics.projectBias(it.kind,it.design,total,c);
        var value=need+(priority>=5?70:priority*7)-capital*55-complexity+mechanics+engines.districtStrategy.focusBonus(it.kind,s);
        if(site.origin&&engines.districtStrategy.conflict(it.kind,site,z,it.object))return null;
        var district=state.areaPlan;
        var development=!!(district&&site.origin&&engines.districtStrategy.destination(district,it.kind,site,z,it.object));
        if(district&&district.intent&&development)value+=75;
        value+=engines.scenarioLearning.projectBias(p,development?1:0);
        if(p.strategicInvestment||p.strategicAccess&&p.strategicAccess.strategicInvestment){
            // Uncertain layout is a cost; actual measured scarcity and deadline
            // may compensate. Prefer completed proposals where benefit is equal.
            value+=Math.min(65,Math.log(1+state.spaceMisses+state.noSiteRounds)*12)+(c.valueUrgent?20*c.valuePressure:0)-28;
        }
        return {value:value,total:total,purchases:purchases,route:route.length,land:lots.filter(function(t){return t.setting===0;}).length,rights:lots.filter(function(t){return t.setting===1;}).length,kind:it.kind.type,priority:priority,mechanics:mechanics};
    }
    function choose(plans,budget,s,trace){
        var best=null,metric=null,valid=plans.map(function(p){return {plan:p,metric:p&&evaluate(p,budget,s)};}).filter(function(r){return !!r.metric;});
        valid.forEach(function(r){
            var p=r.plan,v=r.metric, it=itemOf(p);
            if((p.strategicInvestment||p.strategicAccess&&p.strategicAccess.strategicInvestment)&&valid.some(function(other){
                var q=other.plan,qi=itemOf(q);
                return qi&&qi.kind.cat===it.kind.cat&&(q.construction||q.project&&q.project.site)&&!(q.strategicInvestment||q.strategicAccess);
            })){
                if(trace)state.trace.push('Exact '+it.kind.cat+' investment ready; speculative purchase deferred');
                return;
            }
            if(trace)state.trace.push('Project compare '+p.label+' | utility '+v.value.toFixed(1)+' | mechanics '+v.mechanics+' | total '+engines.config.money(v.total)+' | land '+v.land+' rights '+v.rights);
            if(!metric||v.value>metric.value||v.value===metric.value&&v.total<metric.total){best=p;metric=v;}
        });
        if(trace&&best)state.trace.unshift('Dynamic choice: '+best.label+' | utility '+metric.value.toFixed(1));
        return best;
    }
    function noteOwned(p){
        if(state.dry||!p||!p.construction||!p.kind)return;
        sync();var key=p.kind.type,prev=owned[key];
        if(!prev||prev.pass!==state.placementPass||p.score>prev.plan.score)owned[key]={pass:state.placementPass,plan:p};
    }
    function liveOwned(p,budget){
        if(!p||!p.site||!p.kind||p.kind.flat&&!eligible(itemOf(p),budget))return false;
        if(!p.kind.flat&&p.kind.cat!=='shop')return false;
        if(engines.districtStrategy.conflict(p.kind,p.site,p.z,p.args&&p.args.rideObject))return false;
        var site=p.site,z=p.z,k=p.kind,cache=engines.mapSurvey.tileCache,preview=engines.mapSurvey.landPreview,connections=engines.rideAccess.connectionCache,
            active=engines.designCache.activeDesign,work=engines.workScheduler.planningWork;
        engines.mapSurvey.tileCache={};engines.mapSurvey.landPreview=null;engines.rideAccess.connectionCache={};engines.designCache.activeDesign=site.design||null;engines.workScheduler.planningWork=null;
        try{
            if(!site.anchor||engines.networkExpansion.anchorConnected(site.anchor,z)===false||!engines.pathGeometry.normal(site.anchor,z)||!site.paths.every(function(t){return engines.pathGeometry.pathSpace(t.p,z,!!t.queue);}))return false;
            if(engines.verification.portalConflict(site,z)||engines.verification.accessConflict(site,z)||!engines.verification.reusedExitsValid(site,z,true))return false;
            if(k.tracked){
                if(!site.design||!engines.trackGeometry.designFits(site.design,site.origin,site.dir,z,k)||engines.importFailures.importSiteBlocked(k,site.design,site,z))return false;
                var match=engines.layoutOriginality.compareLayouts(k.type,site.design,engines.layoutOriginality.layoutMetrics(site.design));
                if(match.exact||match.globalRejected||!engines.courseQuality.enforceCourse(k,site.design))return false;
                return engines.coasterEngineering.siteGate(k,site.design,site,z,budget,p.estimatedCost).ok;
            }
            return !engines.buildVolume.projectSupportIssue({item:{kind:k},site:site,z:z})&&(site.footprint||[]).length>0&&site.footprint.every(function(p){return k.flat?engines.buildVolume.rideFootFree(p,z,k):engines.buildVolume.shopFootFree(p,z,k);});
        }catch(e){return false;}finally{engines.mapSurvey.tileCache=cache;engines.mapSurvey.landPreview=preview;engines.rideAccess.connectionCache=connections;engines.designCache.activeDesign=active;engines.workScheduler.planningWork=work;}
    }
    // At a foreground deadline, recover evaluated plans, never partial geometry.
    // Recheck the live map, native researched entry, demand and budget.
    function readyChoice(s,budget,requireBackground){
        if(state.dry||!state.running||!engines.moduleSettings.autoBuild()||state.expansionProject)return null;
        sync();
        var network=engines.networkExpansion.hasReady()?engines.networkExpansion.readyPlan(s,budget,false):null,
            land=engines.landSearchState.hasReady()?engines.landSearchState.readyPlan(s,budget):null;
        if(land&&!land.project&&!engines.districtAcquisition.approved(land,s)){engines.landSearchState.resetSearch();land=null;}
        if(requireBackground&&!network&&!land)return null;
        var options=[network,land], inv=engines.inventory.researchedRides(true)||[];
        Object.keys(owned).forEach(function(key){
            var a=owned[key],p=a.plan,k=p.kind;
            if(a.pass!==state.placementPass||!p.args||!inv.some(function(it){return it.rideType===k.type&&it.object===p.args.rideObject;})||
                !engines.rideDemand.catalogBuildable(k,budget,{allowed:true})||!engines.rideDemand.liveTypeAllowed(k,budget)||
                state.blocked[p.key]>state.cycles||!k.flat&&map.rides.filter(function(r){return r.type===k.type;}).length>=engines.rideDemand.rideTypeTarget(k,s,budget,map.rides)||
                !Number.isFinite(p.estimatedCost)||p.estimatedCost>budget||!liveOwned(p,budget))return;
            options.push(Object.assign({},p,{budget:Math.min(p.budget,budget),finance:null}));
        });
        return choose(options,budget,s,true);
    }
    function ownedAlternative(p,budget,s){
        sync();var it=itemOf(p);if(!it)return null;
        var local=owned[it.kind.type],options=[p];
        if(local&&liveOwned(local.plan,budget))options.unshift(local.plan);
        var network=engines.networkExpansion.readyPlan(s,budget,false);
        if(network&&!network.landPurchase&&itemOf(network).kind.type===it.kind.type)options.unshift(network);
        var winner=choose(options,budget,s,false);
        return winner&&winner!==p?winner:null;
    }
    return Object.freeze({itemOf:itemOf,eligible:eligible,canExplore:canExplore,evaluate:evaluate,choose:choose,noteOwned:noteOwned,liveOwned:liveOwned,ownedAlternative:ownedAlternative,readyChoice:readyChoice});
}
