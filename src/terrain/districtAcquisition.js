/* Autonomous Park AI v0.22.11 – strategic, connected district acquisition. */
function createDistrictAcquisitionMotor(engines, registerInitializer) {
    "use strict";
    var state,pending;
    registerInitializer(7.5,function(){state=engines.parkState.state;pending=null;});
    function eligible(s){
        return !!(state.landExpansion&&engines.moduleSettings.autoBuild()&&s.openRides>0&&date.ticksElapsed>=state.landRetryUntil&&!state.expansionProject&&!hasPending()&&engines.districtStrategy.speculativeDistrictAllowed()&&!engines.districtStrategy.activeArea());
    }
    function report(status,detail){
        if(state.dry)return;
        var j=state.acquisitionJournal||(state.acquisitionJournal={events:[]});
        if(!Array.isArray(j.events))j.events=[];
        var last=j.events[j.events.length-1], entry={month:date.monthsElapsed,tick:date.ticksElapsed,status:status,detail:String(detail||'').slice(0,240)};
        if(last&&last.month===entry.month&&last.status===entry.status&&last.detail===entry.detail){last.tick=entry.tick;last.repeats=(last.repeats||1)+1;return;}
        j.events.push(entry);if(j.events.length>48)j.events.shift();
    }
    function want(s){
        if(!s||!(s.openRides>0)||!state.landExpansion||!engines.moduleSettings.autoBuild()||state.expansionProject||hasPending()||engines.districtStrategy.activeArea())return false;
        return engines.scenario.scenarioGrowthNeeded(s)||state.spaceMisses>0||state.noSiteRounds>0||state.rideDryRounds>0;
    }
    function candidates(inventory,s,budget){
        if(!want(s)||!engines.acquisitionAvailability.allowed())return [];
        var seen={};
        return (inventory||[]).map(function(r){
            var k=engines.inventory.catalogKind(r.rideType);
            if(!k||!k.flat||seen[k.type]||!engines.rideDemand.catalogBuildable(k,budget,{allowed:true})||
                !engines.rideDemand.canAddRideType(k,s,budget,map.rides)||!engines.buildVolume.growthEligible({kind:k},budget))return null;
            seen[k.type]=true;
            return {kind:k,object:r.object,score:75+engines.buildPriority.styleBias(k)+engines.districtStrategy.focusBonus(k,s),priority:engines.buildPriority.buildPriority(k,false)};
        }).filter(Boolean).sort(engines.buildPriority.compareBuild);
    }
    function approved(plan,s){
        var a=plan&&(plan.strategicAccess||plan);
        if(!a||!a.landDistrict||!a.strategicInvestment||!a.intent||!Array.isArray(a.plots)||a.plots.length<a.minimumRoom||!Array.isArray(a.route)||!a.route.length||
            !state.landExpansion||!engines.moduleSettings.autoBuild())return false;
        var inv=engines.inventory.researchedRides(true)||[], k=engines.inventory.catalogKind(a.intent.type);
        if(!k||!k.flat||!inv.some(function(r){return r.rideType===a.intent.type&&r.object===a.intent.object;}))return false;
        // Already acquired access is a committed investment, not a new speculative purchase.
        if(plan.landPurchase)return want(s)&&engines.rideDemand.catalogBuildable(k,plan.budget,{allowed:true})&&engines.rideDemand.canAddRideType(k,s,plan.budget,map.rides);
        return true;
    }
    function intentions(items){
        // A researched ride type is a legitimate construction intent even
        // before any exact layout is selected; do not generate or approve a track here.
        return items.filter(function(a){return a&&a.kind&&a.kind.flat;});
    }
    function checkedRoute(route){
        if(!Array.isArray(route)||!route.length)return null;
        var first=route[0],source=engines.expansionGeometry.expansionSource(first,engines.expansionGeometry.expansionLive(first.prev)),root=engines.growthMemory.growthRoot({x:first.prev.x,y:first.prev.y,z:source?source.baseZ:first.inZ===undefined?first.z:first.inZ});
        if(!root || engines.growthMemory.growthStart(root,first.d)!==first.inZ)return null;
        var checked=[],planned=[root.p];
        for(var i=0;i<route.length;i++){
            var t=Object.assign({},route[i]),prev=checked.length?checked[checked.length-1]:null;
            if(prev&&(!engines.coordinates.same(prev.p,t.prev)||prev.endZ!==t.inZ||prev.sd!==null&&prev.d!==t.d))return null;
            if(!engines.growthSearch.growthFits(t,planned))return null;
            checked.push(t);planned.push(t.p);
        }
        if(checked[checked.length-1].sd!==null)return null;
        return {route:checked,materials:root.m};
    }
    function routeCost(route){
        return engines.expansionProject.routeCost(route);
    }
    function requirement(p,z,height,full){
        var g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(p.x,p.y));
        return engines.rightsPolicy.requirement(g,z,height,full,engines.mapSurvey.previewSetting(p,g)>=0);
    }
    function acquisitions(route,plots){
        var lots={},invalid=false;
        function add(p,z,h,full){
            var setting=requirement(p,z,h,full),k=engines.coordinates.key(p);
            if(setting===-1){invalid=true;return;}
            if(setting===-2)return;
            if(!lots[k]||setting===0)lots[k]={p:{x:p.x,y:p.y},setting:setting};
        }
        route.forEach(function(t){add(t.p,t.z,t.sd===null?32:48,!!t.terrain||!!(t.trees&&t.trees.length));});
        var last=route[route.length-1];
        plots.forEach(function(p){add(p,last.z,32,true);});
        if(invalid)return null;
        return Object.keys(lots).map(function(k){return lots[k];}).sort(function(a,b){return a.setting-b.setting;});
    }
    function collectPlots(last,route,minimum,target,allowUnderground,cap,baseCost,noMoney,kind){
        // Adjacent contiguous buildable volume at the landing level; every
        // acquired tile must be part of the selected usable cluster or route.
        var seen={},todo=[last.p],at=0,plots=[],planned=route.map(function(t){return t.p;}),cost=baseCost,price=noMoney?0:park.landPrice;
        seen[engines.coordinates.key(last.p)]=true;
        while(at<todo.length&&plots.length<target){
            var p=todo[at++];
            if(!engines.coordinates.same(p,last.p)){
                var need=requirement(p,last.z,32,true);
                if(need===-1 || need===0&&(!Number.isSafeInteger(price)||price<0||cost+price>cap))continue;
                if(need===0)cost+=price;
                plots.push({x:p.x,y:p.y});
            }
            for(var d=0;d<4;d++){
                var q=engines.coordinates.add(p,d),key=engines.coordinates.key(q);
                if(seen[key]||Math.abs(q.x-last.p.x)>4||Math.abs(q.y-last.p.y)>4||engines.coordinates.contains(planned,q))continue;
                seen[key]=true;
                if(engines.buildVolume.growthDistrictSpace(q,last.z,allowUnderground)&&!engines.pathGeometry.hasAnyPath(q,last.z)&&engines.topLevel.supportAllowed(kind,engines.mapSurvey.surface(engines.mapSurvey.elements(q.x,q.y)),last.z,kind.tracked?48:96))todo.push(q);
            }
        }
        return plots.length>=minimum?plots:null;
    }
    function quoteDistrict(items,access,budget,scarcity){
        if(!engines.mapSurvey.landPreview||!engines.districtStrategy.speculativeDistrictAllowed()||engines.districtStrategy.activeArea())return null;
        var checked=checkedRoute(access.route);
        if(!checked)return null;
        var route=checked.route,last=route[route.length-1],raw=engines.mapSurvey.surface(engines.mapSurvey.rawElements(last.p.x,last.p.y));
        if(!raw||!(raw.hasOwnership||engines.rightsPolicy.offered(raw,0)))return null;
        var usable=intentions(items).filter(function(a){return engines.buildVolume.growthEligible(a,budget);});
        if(!usable.length)return null;
        var noMoney=park.getFlag('noMoney'),routeBudget=routeCost(route),chosen=usable.filter(function(a){return noMoney||routeBudget+Math.ceil(1.15*engines.constructionCosts.estimate(a.kind,a.design))+2000<=budget;}).sort(engines.buildPriority.compareBuild)[0];
        if(!chosen)return null;
        var allowUnderground=chosen.kind.tracked&&!engines.buildVolume.waterOnlyTrack(chosen.kind);
        var landing=engines.mapSurvey.surface(engines.mapSurvey.elements(last.p.x,last.p.y));
        if(!engines.buildVolume.growthLandingAllowed(engines.buildVolume.waterOnlyTrack(chosen.kind),landing,last.z)||!engines.buildVolume.growthDistrictSpace(last.p,last.z,allowUnderground))return null;
        if(route.filter(function(t){return !!t.terrain;}).length>6||route.reduce(function(n,t){return n+(t.trees?t.trees.length:0);},0)>8)return null;
        var rideReserve=Math.ceil(1.15*engines.constructionCosts.estimate(chosen.kind,chosen.design))+2000;
        var buildCost=routeBudget+rideReserve,cap=engines.landGeometry.landQuoteLimit(budget,buildCost,state.profile,scarcity,state.spaceMisses);
        if(!noMoney&&budget<buildCost)return null;
        var base=acquisitions(route,[last.p]);
        if(!base)return null;
        var cost=base.reduce(function(n,t){return n+(noMoney?0:engines.landGeometry.landCosts(t.setting));},0);
        if(!Number.isSafeInteger(cost)||cost<0||cost>cap)return null;
        var minimum=Math.max(12,engines.buildVolume.growthRoomMinimum([chosen])),target=Math.max(minimum,Math.min(80,minimum+Math.ceil(Math.sqrt((park.guests||0)+1)/3)+state.spaceMisses));
        var plots=collectPlots(last,route,minimum,target,allowUnderground,cap,cost,noMoney,chosen.kind);
        if(!plots)return null;
        var steps=acquisitions(route,plots.concat([last.p]));
        if(!steps||!steps.length)return null;
        cost=steps.reduce(function(n,t){return n+(noMoney?0:engines.landGeometry.landCosts(t.setting));},0);
        if(!Number.isSafeInteger(cost)||cost<0||cost>cap||budget<buildCost+cost)return null;
        var land=steps.filter(function(t){return t.setting===0;}).length,rights=steps.length-land,key=engines.coordinates.key(last.p);
        var plan={expansion:true,strategic:true,landDistrict:true,areaRoom:plots.length,plots:plots,minimumRoom:minimum,allowUnderground:allowUnderground,route:route,materials:checked.materials,key:access.key,budget:routeBudget,rideReserve:rideReserve,priority:7,score:236,label:'Build acquired district access ('+key+')'};
        plan.intent={type:chosen.kind.type,object:chosen.object};
        return {landPurchase:true,decisionItem:chosen,strategicAccess:plan,preview:Object.assign({},engines.mapSurvey.landPreview),steps:steps,buildCost:buildCost,budget:budget,landLimit:cap,month:date.monthsElapsed,score:224,priority:7,label:'Acquire district: '+land+' land / '+rights+' rights, '+plots.length+' usable tiles ('+key+')'};
    }
    function validate(plan,beforeBuy){
        var access=beforeBuy?plan.strategicAccess:plan,preview=engines.mapSurvey.landPreview;
        if(!access||!access.route||!access.plots||!beforeBuy&&access.prefix&&!access.prefix.every(function(t){return engines.expansionGeometry.expansionLink(t);}))return false;
        if(beforeBuy)engines.mapSurvey.landPreview=plan.preview;
        try{
            var checked=checkedRoute(access.route);
            if(!checked||routeCost(checked.route)>access.budget)return false;
            var last=checked.route[checked.route.length-1],g=engines.mapSurvey.surface(engines.mapSurvey.elements(last.p.x,last.p.y));
            if(!g||!g.hasOwnership||!engines.buildVolume.growthDistrictSpace(last.p,last.z,access.allowUnderground))return false;
            var valid=access.plots.every(function(p){return engines.buildVolume.growthDistrictSpace(p,last.z,access.allowUnderground);});
            if(!valid)return false;
            var steps=acquisitions(checked.route,access.plots.concat([last.p]));
            if(!steps||beforeBuy&&steps.length!==plan.steps.length||beforeBuy&&steps.some(function(t){return !plan.steps.some(function(u){return u.setting===t.setting&&engines.coordinates.same(u.p,t.p);});})||!beforeBuy&&steps.length)return false;
            return true;
        }finally{engines.mapSurvey.landPreview=preview;}
    }
    function queueAccess(plan,checkpointOnly){
        pending={plan:plan,epoch:state.epoch,generation:state.generation,profile:state.profile};
        if(plan.strategicInvestment){state.areaPlan={pendingAccess:plan};if(!checkpointOnly)engines.parkStorage.persistPark();}
    }
    function hasPending(){
        if(pending&&(pending.epoch!==state.epoch||pending.generation!==state.generation||pending.profile!==state.profile||!state.landExpansion))pending=null;
        if(!pending&&state.landExpansion&&state.areaPlan&&state.areaPlan.pendingAccess&&state.areaPlan.pendingAccess.strategicInvestment)
            pending={plan:state.areaPlan.pendingAccess,epoch:state.epoch,generation:state.generation,profile:state.profile};
        return !!pending;
    }
    function pendingPlan(s,budget){
        if(!hasPending())return null;
        var p=pending.plan;
        var cap=engines.expansionProject.available(s),cost=routeCost(p.route);
        if(!s.noMoney&&cap<cost+p.rideReserve){state.trace.unshift('Acquired district waiting for protected access and attraction budget');return null;}
        p=Object.assign({},p,{budget:s.noMoney?Infinity:Math.max(cost,cap-p.rideReserve)});
        if(p.strategicInvestment&&!approved(p,s)||!validate(p,false)){
            state.trace.unshift('Acquired district access changed; retain purchased land and replan');
            if(!state.dry)discard();
            return null;
        }
        return p;
    }
    function checkpoint(plan,index){
        var rest=plan.route.slice(index);
        if(rest.length)queueAccess(Object.assign({},plan,{route:rest,prefix:(plan.prefix||[]).concat(plan.route.slice(0,index)),budget:routeCost(rest)}),true);
    }
    function interrupted(plan,index,msg,rejected){
        if(!plan.strategicInvestment)return;
        if(rejected){(plan.prefix||[]).concat(plan.route.slice(0,index)).forEach(function(t){var a=state.ownedPaths[engines.coordinates.key(t.p)+':'+t.z];if(a&&a.id===-1&&!a.foundation&&!a.infrastructure)a.orphan=true;});report('district cancelled',msg+' | retained land for replanning');discard();return;}
        var prefix=(plan.prefix||[]).concat(plan.route.slice(0,index));
        var rest=plan.route.slice(index);
        if(!rest.length)return;
        var next=Object.assign({},plan,{route:rest,prefix:prefix,budget:routeCost(rest)});
        queueAccess(next);report('district paused',msg+' | '+prefix.length+' verified, '+rest.length+' remaining');
    }
    function claim(plan){if(pending&&(pending.plan===plan||pending.plan.key===plan.key))discard();}
    function discard(){pending=null;if(state.areaPlan&&state.areaPlan.pendingAccess){state.areaPlan={};engines.parkStorage.persistPark();}}
    return Object.freeze({checkpoint:checkpoint,interrupted:interrupted,discard:discard,eligible:eligible,intentions:intentions,want:want,candidates:candidates,approved:approved,report:report,quoteDistrict:quoteDistrict,validate:validate,queueAccess:queueAccess,hasPending:hasPending,pendingPlan:pendingPlan,claim:claim});
}
