/* v0.35.1: central ownership of committed expansion, including interrupted access.
 * No native writes. Executors report progress; the planner decides next steps. */
function createExpansionProjectMotor(engines,registerInitializer){
    'use strict';
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function available(s){return s.noMoney?Infinity:Math.max(0,s.cash-engines.reserves.financeReserve(s));}
    function estimate(t){
        var g=engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x,t.p.y));
        // Conservative height-dependent estimate, not a native support guarantee.
        var base=g&&Number.isFinite(g.baseZ)?g.baseZ:t.z,
            lift=Math.max(0,t.z+(t.sd===null?0:16)-base),
            supports=Math.ceil(lift/16)*50,
            q=state.pathCostEvidence&&state.pathCostEvidence[quoteKey(t,g)];
        return Math.max(300+supports,q||0)+(t.terrain?800:0)+(t.trees?t.trees.length*500:0);
    }
    function quoteKey(t,g){return (g?Math.max(0,Math.ceil((t.z-g.baseZ)/16)):0)+':'+(t.sd===null?'flat':'slope');}
    function observe(t,cost){
        if(!Number.isFinite(cost)||cost<0||park.getFlag('noMoney')||state.dry)return;
        var g=engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x,t.p.y)), k=quoteKey(t,g), m=state.pathCostEvidence||(state.pathCostEvidence={});
        m[k]=Math.max(m[k]||0,cost);
    }
    function routeCost(route){return (route||[]).reduce(function(n,t){return n+estimate(t);},0);}
    function report(status,detail){
        engines.districtAcquisition.report(status,detail);
        engines.roundMonitor.event(engines.roundMonitor.latestRound(),'PROJECT '+status.toUpperCase(),detail);
    }
    function label(ep){return ep&&ep.item&&ep.item.kind?ep.item.kind.name:'Expansion';}
    function release(ep,reason){
        if(state.dry||!ep)return;
        (ep.route||[]).forEach(function(t){var a=state.ownedPaths[engines.coordinates.key(t.p)+':'+t.z];if(a&&a.id===-1&&!a.foundation&&!a.infrastructure)a.orphan=true;});
        if(state.expansionProject===ep)state.expansionProject=null;
        report('cancelled',label(ep)+' | '+reason+' | acquired land retained; unused leaves eligible for cleanup');
        engines.parkStorage.persistPark();
    }
    function begin(plan){
        if(!plan.project)return;
        // Do not remove the owner when dispatching a subtask. Keep the existing
        // route history and a serializable remaining plan (no circular links).
        var ep=state.expansionProject||plan.project;
        var access=Object.assign({},plan);delete access.project;delete access.expansionProject;
        access.networkExpansion=false;access.landCorridor=true;
        ep.profile=state.profile;ep.route=ep.route||[];
        if(plan.reusedPrefix){
            ep.route.forEach(function(t){if(!plan.reusedPrefix.some(function(u){return u.z===t.z&&engines.coordinates.same(u.p,t.p);})){var a=state.ownedPaths[engines.coordinates.key(t.p)+':'+t.z];if(a&&a.id===-1&&!a.foundation&&!a.infrastructure)a.orphan=true;}});
            ep.route=plan.reusedPrefix;
        }
        delete access.reusedPrefix;if(plan.rootProof)ep.rootProof=plan.rootProof;ep.accessPlan=access;
        ep.committed=true;ep.phase='access';delete ep.repair;
        state.expansionProject=ep;
        engines.parkStorage.persistPark();
    }
    function checkpoint(plan,index){
        if(!plan.project||!state.expansionProject)return;
        var ep=state.expansionProject,t=plan.route[index-1];if(!t)return;
        if(!ep.route.some(function(p){return p.z===t.z&&engines.coordinates.same(p.p,t.p);}))ep.route.push(t);
        ep.accessPlan.route=plan.route.slice(index);
        ep.phase='access';
        // Map-save and transaction-finish persist the live checkpoint; avoid
        // serializing the entire learning registry for every single path tile.
    }
    function end(plan,index,success,rejected,msg){
        if(!plan.project||!state.expansionProject)return;
        var ep=state.expansionProject;
        if(success){delete ep.accessPlan;delete ep.repair;delete ep.lastReason;delete ep.retryTick;ep.phase='ride';report('access ready',label(ep)+' | '+ep.route.length+' verified access tiles');return;}
        ep.accessPlan.route=plan.route.slice(index);
        ep.phase=rejected?'route repair':'waiting';
        ep.lastReason=msg;
        ep.retryTick=date.ticksElapsed+64;
        if(rejected){ep.repair=true;delete ep.accessPlan;}
        report('paused',label(ep)+' | '+index+'/'+plan.route.length+' this pass | '+msg);
    }
    function valid(ep){return !!(ep&&ep.item&&ep.item.kind&&ep.site&&Array.isArray(ep.route)&&Number.isFinite(ep.z));}
    function prefixValid(ep){var root=ep.rootProof||ep.accessPlan&&ep.accessPlan.rootProof;if(root&&!engines.networkExpansion.connectedRoot(root))return false;return (ep.route||[]).every(function(t){return engines.expansionGeometry.expansionLink(t);});}
    function pending(ep,s,budget){
        if(!valid(ep))return null;
        if(ep.profile!==state.profile||!engines.moduleSettings.autoBuild()||!engines.rideDemand.boatHireAllowed(ep.item.kind)||!engines.inventory.researchedRides(true).some(function(r){return r.rideType===ep.item.kind.type&&r.object===ep.item.object;})){
            release(ep,'settings or researched attraction changed');return null;
        }
        if(engines.buildVolume.projectSupportIssue(ep)){release(ep,'reserved attraction support envelope changed');return null;}
        if(ep.accessPlan && !prefixValid(ep)){
            if(!state.dry){ep.repair=true;delete ep.accessPlan;ep.phase='route repair';report('replan',label(ep)+' | previously verified connection changed');}
            return null;
        }
        if(ep.landPlan){
            var lp=ep.landPlan,cap=available(s),left=lp.steps.filter(function(t){var g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(t.p.x,t.p.y));return !(g&&(t.setting===0?g.hasOwnership:g.hasOwnership||g.hasConstructionRights));});
            if(!left.length){if(!state.dry){delete ep.landPlan;ep.phase=ep.accessPlan?'access':'ride';report('land ready',label(ep)+' | remaining parcels already owned');}return null;}
            var purchase=left.reduce(function(n,t){return n+(s.noMoney?0:engines.landGeometry.landCosts(t.setting));},0);
            var build=lp.buildCost;
            if(!s.noMoney&&(!Number.isFinite(purchase)||cap<purchase+build)||date.ticksElapsed<(state.landRetryUntil||0)){state.trace.unshift('Committed '+label(ep)+' | waiting for remaining parcels and ride budget');return null;}
            var retry=Object.assign({},lp,{project:ep,steps:left,budget:cap,landLimit:s.noMoney?Infinity:cap-build});
            if(engines.landPurchasePlanner.validateCandidate(retry,s,cap)==='changed'){release(ep,'remaining parcel ownership or project geometry changed');return null;}
            return retry;
        }
        if(ep.repair)return engines.networkExpansion.repairPlan(ep,s,available(s));
        if(!ep.accessPlan)return null;
        var a=ep.accessPlan,cap=available(s),cost=routeCost(a.route),need=cost+(a.rideReserve||0);
        if(!a.route.length){if(!state.dry){delete ep.accessPlan;ep.phase='ride';}return null;}
        if(!s.noMoney&&(cap<need||date.ticksElapsed<(ep.retryTick||0))){
            if(!state.dry&&cap<need){
                if(ep.waitMonth===undefined){ep.waitMonth=date.monthsElapsed;ep.waitCash=cap;}
                else if(date.monthsElapsed>ep.waitMonth&&cap<=ep.waitCash&&engines.reserves.operatingProfit(date.monthsElapsed)!==null&&engines.reserves.operatingProfit(date.monthsElapsed)<=0){release(ep,'remaining access and ride unaffordable with no operating recovery; compare new projects');return null;}
            }
            state.trace.unshift('Committed '+label(ep)+' | waiting for remaining access + reserved ride | need '+engines.config.money(need)+' / spare '+engines.config.money(cap));return null;}
        if(!state.dry){delete ep.waitMonth;delete ep.waitCash;}
        return Object.assign({},a,{project:ep,landCorridor:true,expansionProject:ep,budget:s.noMoney?Infinity:Math.max(0,cap-(a.rideReserve||0)),score:236,priority:ep.item.priority});
    }
    function status(){var ep=state.expansionProject;return valid(ep)?'Project: '+label(ep)+' | '+(ep.phase||'reserved')+' | '+ep.route.length+' access verified'+(ep.accessPlan?' / '+ep.accessPlan.route.length+' remaining':'')+(ep.lastReason?' | '+ep.lastReason:''):'';}
    return Object.freeze({available:available,estimate:estimate,observe:observe,routeCost:routeCost,report:report,release:release,begin:begin,checkpoint:checkpoint,end:end,valid:valid,prefixValid:prefixValid,pending:pending,status:status});
}
