/*
 * Autonomous Park AI v0.22.0 – terrain/landPurchasePlanner
 * Owns land purchase planner responsibilities.
 * Explicit dependencies: buildVolume, config, constructionCosts, coordinates, designCache, districtAcquisition, expansionPlanner, growthMemory, growthSearch, importFailures, landGeometry, landNecessity, mapSurvey, moduleSettings, parkState, pathGeometry, rideAccess, rightsPolicy, siteSearch, trackGeometry, verification, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createLandPurchasePlannerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function nearSale(root,radius,w){
        if(w.sale!==undefined)return w.sale;
        // Chebyshev rings, closest first. Record independent rights flags rather
        // than start at a remote corner of a 97x97 square each search.
        for(var r=w.r||1;r<=radius;r++){
            w.r=r;
            for(var a=w.a||0;a<8*r;a++){
                w.a=a;
                engines.workScheduler.workCheck();
                var edge=Math.floor(a/(2*r)),offset=a%(2*r),dx=edge===0?-r+offset:edge===1?r:edge===2?r-offset:-r,dy=edge===0?-r:edge===1?-r+offset:edge===2?r:r-offset;
                var g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(root.x+dx,root.y+dy));
                if(engines.rightsPolicy.offered(g,0))w.land=(w.land||0)+1;
                if(engines.rightsPolicy.offered(g,1))w.rights=(w.rights||0)+1;
                w.a=a+1;
            }
            if(w.land||w.rights){w.distance=r;return w.sale=true;}
            w.a=0;w.r=r+1;
        }
        return w.sale=false;
    }

    function landPurchasePlan(available, roots, profile, budget, s, concreteOnly, strategicInvestment){
        if(!roots.length||!engines.investmentDecision.canExplore(available,budget)&&concreteOnly!==false)return null;
        if(!state.landExpansion||!engines.moduleSettings.autoBuild()||state.expansionProject||date.ticksElapsed<state.landRetryUntil||!roots.length)return null;
        var scarcity=engines.landGeometry.landScarcity(roots);
        // Diagnostics only: a generic free patch no longer vetoes a concrete project.
        state.trace.unshift('Acquisition search: '+scarcity.free+'/'+scarcity.owned+' sampled free owned tiles; compare actual connected project');
        function permittedLots(lots,item){return !!(lots&&lots.length);}
        var w=engines.workScheduler.workCell('land-search'),
            items=w.items||(w.items=available.filter(function(it){return engines.investmentDecision.eligible(it,budget);}).sort(engines.buildPriority.compareBuild)),
            radius=w.radius||(w.radius=Math.max(map.size.x,map.size.y)-1),oldPrefix=engines.workScheduler.planningWork&&engines.workScheduler.planningWork.prefix;
        var strategic=concreteOnly===false&&engines.districtAcquisition.eligible(s), intent=engines.districtAcquisition.intentions(available);
        if(strategicInvestment){
            // A sampled scarcity is not a map-wide proof. Real failed searches or
            // low usable room provide positive pressure; live access/plots still required.
            strategic=strategic&&engines.districtAcquisition.want(s)&&(scarcity.scarce||state.spaceMisses>0||state.noSiteRounds>0);
            if(!strategic)return null;
        }
        if(!items.length&&(!strategic||!intent.length))return null;
        // Prefer live outward-capable path roots. A full park may have only
        // one viable bridge approach, not the first six highest room scores.
        if(!w.roots){
            var rw=engines.workScheduler.workCell('land-frontiers'),list=rw.list||(rw.list=concreteOnly===false?roots.slice(0,48):roots.filter(function(r){return engines.networkExpansion.anchorConnected(r,r.z)!==false;})),out=rw.out||(rw.out=[]);
            try{
                for(var ri=rw.at||0;ri<list.length;ri++){
                    rw.at=ri;engines.workScheduler.workCheck();
                    var root=list[ri],live=engines.growthMemory.growthRoot(root);
                    if(live){
                        engines.mapSurvey.landPreview={x:root.x,y:root.y,radius:radius};
                        var dirs=0;
                        for(var d=0;d<4;d++){
                            var h=engines.growthMemory.growthStart(live,d);
                            if(h!==null&&[0,1,-1].some(function(c){return engines.growthSearch.growthFits(engines.growthMemory.growthStep(live.p,d,h,c),[live.p]);}))dirs++;
                        }
                        if(dirs)out.push(root);
                    }
                    rw.at=ri+1;
                }
            }finally{engines.mapSurvey.landPreview=null;}
            w.roots=out.concat(list.filter(function(r){return out.indexOf(r)<0;}));if(concreteOnly===false)w.roots=w.roots.slice(0,12);
        }
        var candidates=w.roots;
        // Finish a strategic corridor search across the shortlisted boundary
        // roots before spending time packing full coaster layouts into plots.
        if(strategic&&intent.length&&!w.districtDone){
            for(var di=w.districtAt||0;di<candidates.length;di++){
                w.districtAt=di;
                var root=candidates[di], inv=engines.workScheduler.workCell('district-sale:'+di);
                if(!nearSale(root,radius,inv)){w.districtAt=di+1;continue;}
                engines.mapSurvey.landPreview={x:root.x,y:root.y,radius:radius};
                try{
                    if(engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix='district-rights:'+di+':';
                    var result=engines.expansionPlanner.growthRoutePlan(intent,[root],budget,{scarcity:scarcity});
                    if(result&&(!result.landPurchase||permittedLots(result.steps))){
                        state.trace.unshift('Rights inventory: nearby land '+(inv.land||0)+' / rights '+(inv.rights||0)+' at distance '+inv.distance+' | '+result.label);
                        if(result.landPurchase)result.ownedSpaceRoots=roots.slice(0,8);
                        if(strategicInvestment&&result.strategicAccess){
                            result.strategicInvestment=true;result.strategicAccess.strategicInvestment=true;
                            if(!engines.districtAcquisition.approved(result,s))continue;
                            state.trace.unshift('Strategic investment: connected district before exact ride design');
                        }
                        return result;
                    }
                }finally{
                    engines.mapSurvey.landPreview=null;
                    if(engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix=oldPrefix;
                }
                w.districtAt=di+1;
            }
            w.districtDone=true;
        }
        if(strategicInvestment||!items.length)return null;
        for (var i = w.i || 0; i < candidates.length; i++){
            w.i = i;
            var root = candidates[i], a = engines.mapSurvey.flatPath(engines.mapSurvey.rawElements(root.x, root.y), true, root.z);
            if (!a){
                w.i = i + 1;
                w.j = w.t = w.n = 0;
                continue;
            }
            // Cheap bounded check that purchasable land actually exists nearby.
            var rw = engines.workScheduler.workCell('land-root:' + i);
            nearSale(root,radius,rw);
            if (!rw.sale){
                w.i = i + 1;
                w.j = w.t = w.n = 0;
                continue;
            }
            engines.mapSurvey.landPreview = {x:root.x, y:root.y, radius:radius};
            try{
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = 'land-root:' + i + ':';
                engines.rideAccess.connectionCache = rw.connections || (rw.connections = {});
                var tasks = rw.tasks || (rw.tasks = engines.siteSearch.siteTasks(root, a, profile, true, true));
                for (var j = w.j || 0; j < items.length; j++){
                    var item = items[j];
                    w.j = j;
                    engines.designCache.activeDesign = item.design || null;
                    for (var ti = w.t || 0; ti < tasks.length; ti++){
                        w.t = ti;
                        var task = tasks[ti], ss = engines.siteSearch.sites(item.kind, task.anchor, task.d, a, profile, root, task.trunk);
                        for (var n = w.n || 0; n < ss.length; n++){
                            w.n = n;
                            var site = ss[n], id = item.kind.type + ':' + engines.coordinates.key(site.origin) + ':' + site.dir + ':' + a.z;
                            if (item.design && engines.importFailures.importSiteBlocked(item.kind, item.design, site, a.z) || item.design && item.design.nativeImport && engines.verification.accessConflict(site, a.z)){
                                w.n = n + 1;
                                continue;
                            }
                            var lots = engines.landGeometry.purchaseFootprint(item, site, a.z, j + ':' + ti + ':' + n);
                            if (!lots || !lots.length||!permittedLots(lots,item)){
                                w.n = n + 1;
                                continue;
                            }
                            var costs = lots.map(function(t){
                                return s.noMoney ? 0:engines.landGeometry.landCosts(t.setting);
                            });
                            if (costs.some(function(c){
                                return !Number.isSafeInteger(c) || c < 0;
                            })){
                                w.n = n + 1;
                                continue;
                            }
                            var cost = costs.reduce(function(a, b){
                                return a + b;
                            }, 0), buildCost = Math.ceil(1.15 * (engines.constructionCosts.estimate(item.kind, item.design, site, a.z) + site.paths.length * 120 + (site.portals || [site]).length * 400)), limit = engines.landGeometry.landQuoteLimit(budget, buildCost, state.profile, scarcity, state.spaceMisses);
                            if (cost > limit || budget < buildCost||!engines.coasterEngineering.siteGate(item.kind,item.design,site,a.z,budget,buildCost).ok){
                                w.n = n + 1;
                                continue;
                            }
                            var lands = lots.filter(function(t){
                                return t.setting === 0;
                            }).length, rights = lots.length - lands;
                            // All purchased tiles belong to this exact connected project. Reserve
                            // the attraction next, rather than spending again on another plot.
                            site.design = item.design || null;
                            state.trace.unshift('Land: ' + scarcity.free + '/' + scarcity.owned + ' sampled owned room | ' + lands + ' land + ' + rights + ' rights | est ' + engines.config.money(cost) + ' | reserve ride ' + engines.config.money(buildCost));
                            return {landPurchase:true, ownedSpaceRoots:roots.slice(0,8), preview:Object.assign({},engines.mapSurvey.landPreview), steps:lots, buildCost:buildCost, budget:budget, landLimit:limit, month:s.month, priority:item.priority, score:Math.min(190, item.score), label:'Buy ' + lands + ' land / ' + rights + ' rights for ' + item.kind.name + ' (' + engines.coordinates.key(site.origin) + ')', project:{item:item, site:site, z:a.z, route:[], profile:state.profile, cashOnly:true}};
                        }
                        w.n = 0;
                        w.t = ti + 1;
                    }
                    w.t = 0;
                    w.j = j + 1;
                }
                // Direct plots exhausted: test a genuine ramp/bridge/tunnel and its destination together.
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = 'land-corridor:' + i + ':';
                var access = engines.expansionPlanner.legacyExpansionPlan(items,[root],profile,budget,{scarcity:scarcity,strategic:strategic});
                if(access&&access.landPurchase&&permittedLots(access.steps,access.project&&access.project.item)){access.ownedSpaceRoots=roots.slice(0,8);return access;}
                if(access && access.project && access.route.length){
                    var ep=access.project, lots=engines.landGeometry.purchaseFootprint(ep.item,ep.site,ep.z,'corridor:'+i,access.route);
                    if(lots && lots.length&&permittedLots(lots,ep.item)){
                        var cost=lots.reduce(function(n,t){return n+(s.noMoney?0:engines.landGeometry.landCosts(t.setting));},0);
                        var routeCost=engines.expansionProject.routeCost(access.route);
                        var rideCost=Math.ceil(1.15*(engines.constructionCosts.estimate(ep.item.kind,ep.item.design,ep.site,ep.z)+ep.site.paths.length*120+(ep.site.portals||[ep.site]).length*400));
                        var buildCost=rideCost+routeCost, limit=engines.landGeometry.landQuoteLimit(budget,buildCost,state.profile,scarcity,state.spaceMisses);
                        if(Number.isSafeInteger(cost)&&cost>=0&&cost<=limit&&budget>=buildCost){
                            ep.profile=state.profile;ep.cashOnly=true;ep.route=[];
                            access.budget=routeCost;access.rideReserve=rideCost;delete access.project;
                            ep.accessPlan=access;
                            state.trace.unshift('Land corridor: '+lots.length+' parcels | '+access.route.length+' bridge/tunnel/access tiles | reserve '+engines.config.money(buildCost));
                            return {landPurchase:true,ownedSpaceRoots:roots.slice(0,8),preview:Object.assign({},engines.mapSurvey.landPreview),steps:lots,buildCost:buildCost,budget:budget,landLimit:limit,month:s.month,priority:ep.item.priority,score:Math.min(190,ep.item.score),label:'Acquire linked land/rights for '+ep.item.kind.name,project:ep};
                        }
                    }
                }
            }finally{
                engines.mapSurvey.landPreview = null;
                engines.designCache.activeDesign = null;
                engines.rideAccess.connectionCache = {};
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = oldPrefix;
            }
            w.i = i + 1;
            w.j = w.t = w.n = 0;
        }
        state.trace.unshift('Land expansion: no affordable connected purchasable project in this work batch');
        return null;
    }

    // Background results are proposals, not locks on the map. Recheck live
    // geometry, sale flags and current cash before returning them to the central decision.
    function validateCandidate(plan,s,budget){
        if(!plan||!plan.steps||!plan.steps.length||!state.landExpansion||!engines.moduleSettings.autoBuild())return 'changed';
        var tiles=engines.mapSurvey.tileCache, preview=engines.mapSurvey.landPreview, design=engines.designCache.activeDesign, connections=engines.rideAccess.connectionCache;
        engines.mapSurvey.tileCache=null;engines.mapSurvey.landPreview=null;engines.rideAccess.connectionCache={};
        try{
            var costs=plan.steps.map(function(t){
                var g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(t.p.x,t.p.y));
                return engines.rightsPolicy.offered(g,t.setting)?(s.noMoney?0:engines.landGeometry.landCosts(t.setting)):null;
            });
            if(costs.some(function(c){return !Number.isSafeInteger(c)||c<0;}))return 'changed';
            var total=costs.reduce(function(a,b){return a+b;},0);
            if(!s.noMoney&&(total>plan.landLimit||total+plan.buildCost>Math.min(budget,plan.budget)))return 'budget';
            if(plan.strategicAccess)return (!plan.strategicInvestment||engines.districtAcquisition.approved(plan,s))&&engines.districtAcquisition.validate(plan,true)?'ok':'changed';
            var ep=plan.project;
            if(!ep||!plan.preview||ep.profile!==state.profile)return 'changed';
            if(!engines.investmentDecision.eligible(ep.item,budget))return 'changed';
            var liveInventory=engines.inventory.researchedRides(true)||[],snapshot=engines.parkAnalysis.analyse();
            if(!liveInventory.some(function(it){return it.rideType===ep.item.kind.type&&it.object===ep.item.object;})||
                !engines.rideDemand.canAddRideType(ep.item.kind,snapshot,budget,map.rides)||
                !engines.rideDemand.repeatAllowed(ep.item.kind,snapshot,budget,map.rides,liveInventory))return 'changed';
            engines.mapSurvey.landPreview=plan.preview;
            engines.designCache.activeDesign=ep.item.design||null;
            var route=ep.accessPlan?ep.accessPlan.route:[], site=ep.site, z=ep.z;
            if(engines.districtStrategy.conflict(ep.item.kind,site,z,ep.item.object))return 'changed';
            if(plan.networkPurchase&&!engines.networkExpansion.validatePurchase(plan,budget))return 'changed';
            if(route.length){
                var first=route[0],root=engines.growthMemory.growthRoot({x:first.prev.x,y:first.prev.y,z:first.inZ}),visited=[first.prev];
                if(!root||engines.growthMemory.growthStart(root,first.d)!==first.inZ)return 'changed';
                for(var i=0;i<route.length;i++){
                    var t=Object.assign({},route[i]),prev=i?route[i-1]:null;
                    if(prev&&(!engines.coordinates.same(prev.p,t.prev)||prev.endZ!==t.inZ)||!engines.growthSearch.growthFits(t,visited))return 'changed';
                    visited.push(t.p);
                }
            }else if(!engines.pathGeometry.normal(site.anchor,z))return 'changed';
            if(!site.paths.every(function(t){return engines.pathGeometry.pathSpace(t.p,z,!!t.queue);}))return 'changed';
            var portals=site.portals||(site.en?[site]:[]);
            if(!portals.every(function(t){return engines.buildVolume.portalSpace(t.en,z,false)&&engines.buildVolume.portalSpace(t.ex,z,true);}))return 'changed';
            if(ep.item.kind.tracked){
                if(!engines.trackGeometry.designFits(ep.item.design,site.origin,site.dir,z,ep.item.kind))return 'changed';
            }else if(!site.footprint.every(function(p){return ep.item.kind.flat?engines.buildVolume.rideFootFree(p,z,ep.item.kind):engines.buildVolume.shopFootFree(p,z,ep.item.kind);}))return 'changed';
            if(!ep.item.kind.tracked&&engines.buildVolume.projectSupportIssue(ep))return 'changed';
            var lots=engines.landGeometry.purchaseFootprint(ep.item,site,z,'background-recheck',route);
            if(!lots||lots.length!==plan.steps.length||lots.some(function(t){return !plan.steps.some(function(u){return u.setting===t.setting&&engines.coordinates.same(u.p,t.p);});}))return 'changed';
            return 'ok';
        }finally{
            engines.mapSurvey.tileCache=tiles;engines.mapSurvey.landPreview=preview;engines.designCache.activeDesign=design;engines.rideAccess.connectionCache=connections;
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        landPurchasePlan: landPurchasePlan,
        validateCandidate: validateCandidate
    });
}
