/*
 * Autonomous Park AI v0.22.0 – paths/districtStrategy
 * Owns district strategy responsibilities.
 * Explicit dependencies: buildVolume, constructionCosts, coordinates, expansionGeometry, mapSurvey, moduleSettings, parkAnalysis, parkState, pathGeometry, reserves, scenario, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createDistrictStrategyMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function activeArea(){
        var a = state.areaPlan;
        if(!a||!a.p||!engines.pathGeometry.normal(a.p,a.z)||!Array.isArray(a.route)||!a.route.length||!a.route.every(engines.expansionGeometry.expansionLink))return null;
        if(!a.strategicInvestment||!a.intent)return Number.isFinite(a.until)&&engines.scenario.gameMonth()<a.until?a:null;
        // A paid speculative district is a reservation, not proof of a ride.
        // Keep it while there is enough live, connected usable volume for its intent.
        if(!Array.isArray(a.plots)||!usableRoom(a))return null;
        return a;
    }

    function usableRoom(a){
        var k=a.intent&&engines.inventory.catalogKind(a.intent.type),minimum=a.minimumRoom||12;
        if(!k)return false;
        var count=0;
        for(var i=0;i<a.plots.length;i++){
            var p=a.plots[i],g=engines.mapSurvey.surface(engines.mapSurvey.elements(p.x,p.y));
            if(engines.buildVolume.growthDistrictSpace(p,a.z,a.allowUnderground)&&engines.topLevel.supportAllowed(k,g,a.z,k.tracked?48:96)&&++count>=minimum)return true;
        }
        return false;
    }
    function matches(a,kind,object){
        return !!(a&&a.intent&&kind&&a.intent.type===kind.type&&(object===undefined||object===a.intent.object));
    }
    function alternative(a,kind){
        var k=a&&a.intent&&engines.inventory.catalogKind(a.intent.type);
        return !!(k&&kind&&k.cat==='rollercoaster'&&kind.cat==='rollercoaster');
    }
    function touches(a,site,z){
        if(!a||!site||!Number.isFinite(z))return false;
        // Reserve actual occupied volume, not all airspace above and below the district.
        var points=(site.footprint||[]).concat(site.paths||[]).concat(site.portals||[site]);
        function hit(p,offset){return !!p&&z+(offset||0)<a.z+48&&z+(offset||0)+48>a.z&&engines.coordinates.contains(a.plots||[],p);}
        if(hit(site.origin,0))return true;
        if(points.some(function(t){return hit(t.p||t,t.z)||hit(t.en,0)||hit(t.ex,0)||hit(t.queue,0)||hit(t.exit,0);}))return true;
        return !!(site.design&&site.origin&&site.design.steps.some(function(t){
            return (t.parts||[]).some(function(f){return hit(engines.coordinates.translated(site.origin,engines.coordinates.rotate(f,site.dir)),f.z);});
        }));
    }
    function conflict(kind,site,z,object){
        var a=state.areaPlan;
        // Cheap early exit on ordinary maps and unrelated XY/Z candidates.
        if(!a||!a.strategicInvestment||!a.intent||(matches(a,kind,object)||alternative(a,kind))||!touches(a,site,z))return false;
        return !!activeArea();
    }
    function destination(a,kind,site,z,object){
        if(!a||!site)return false;
        if(a.intent&&!matches(a,kind,object))return false;
        return touches(a,site,z)||(a.route||[]).some(function(t){return engines.coordinates.same(t.p,site.anchor)&&t.z===z;});
    }
    function adopt(plan){
        var a=state.areaPlan;
        if(state.dry||!a||!a.intent||!plan.site||!plan.site.design||!alternative(a,plan.kind)||matches(a,plan.kind,plan.args.rideObject)||!touches(a,plan.site,plan.z)||!activeArea())return;
        // Only a selected, fully validated concrete coaster may change the
        // paid coaster district's exact target; a flat cannot consume it.
        var old=a.intent.type;
        a.intent={type:plan.kind.type,object:plan.args.rideObject};
        a.rideReserve=Number.isFinite(plan.estimatedCost)?plan.estimatedCost:engines.constructionCosts.estimate(plan.kind,plan.site.design,plan.site,plan.z);
        engines.districtAcquisition.report('district retargeted','Type '+old+' -> '+plan.kind.name+' | selected legal connected geometry');
        engines.parkStorage.persistPark();
    }
    function reserveConflict(kind,cost,s,budget,priority){
        if(!kind||!kind.flat||kind.cat==='rollercoaster'||priority>=5||!s||s.noMoney||!Number.isFinite(cost))return false;
        var a=state.areaPlan;
        if(!a||!a.intent||matches(a,kind)||!Number.isFinite(a.rideReserve)||!activeArea())return false;
        // Essential needs and profitable growth outside the district stay possible.
        // Do not let a discretionary project spend cash already available for
        // the intended attraction. No fixed reserve percentage or flat quota.
        var available=engines.expansionProject.available(s);
        return available>=a.rideReserve&&available-cost<a.rideReserve;
    }
    function focusBonus(kind,s){
        if(!kind||kind.cat!=='rollercoaster'||!state.scenarioAware||engines.scenario.guestPreference().gentle)return 0;
        var mix=engines.coasterMix.advice(s),c=engines.scenario.scenarioStrategy(s);
        // Continuous, contextual demand; a ratio is advice, not a quota.
        var debt=Math.max(0,mix.debt||0),pressure=c.valueUrgent?Math.max(0,c.valuePressure||0):0;
        if(kind.cat==='rollercoaster')return Math.round(Math.min(130,debt*24+pressure*24));
        return 0;
    }
    function reconcile(s,inventory,budget){
        if(state.dry||state.expansionProject)return;
        var a=state.areaPlan;
        if(!a||!a.strategicInvestment||!a.p||a.pendingAccess)return;
        // Old saves lost the original intent. Reassign from current demand explicitly,
        // never infer that the old purchase was for a particular ride.
        if(!a.intent&&Array.isArray(a.plots)){
            var options=inventory.map(function(r){var k=engines.inventory.catalogKind(r.rideType);
                if(!k||!k.flat||!engines.rideDemand.catalogBuildable(k,budget,{allowed:true})||!engines.rideDemand.canAddRideType(k,s,budget,map.rides))return null;
                return {kind:k,object:r.object,priority:engines.buildPriority.buildPriority(k,false),score:engines.buildPriority.styleBias(k)+focusBonus(k,s)};
            }).filter(Boolean).sort(engines.buildPriority.compareBuild);
            for(var i=0;i<options.length;i++){
                var it=options[i],candidate=Object.assign({},a,{intent:{type:it.kind.type,object:it.object},minimumRoom:Math.max(12,engines.buildVolume.growthRoomMinimum([it])),allowUnderground:it.kind.tracked&&!engines.buildVolume.waterOnlyTrack(it.kind)});
                if(usableRoom(candidate)){a=state.areaPlan=candidate;engines.districtAcquisition.report('district reassigned','Legacy district explicitly reserved for '+it.kind.name);engines.parkStorage.persistPark();break;}
            }
        }
        if(!a.intent)return;
        var k=engines.inventory.catalogKind(a.intent.type);
        if(!k||!inventory.some(function(r){return r.rideType===a.intent.type&&r.object===a.intent.object;})||!state.legacyTracks&&k.tracked||!activeArea()){
            // Leave all owned parcels and connected public paths intact. Re-evaluate
            // the actual space rather than let one unusable tile block future expansion.
            state.areaPlan={month:a.month};
            (a.route||[]).forEach(function(t){var o=state.ownedPaths[engines.coordinates.key(t.p)+':'+t.z];if(o&&o.id===-1&&o.district){o.infrastructure=true;o.orphan=false;delete o.expires;delete o.district;}});
            engines.districtAcquisition.report('district replan','Reserved ride/volume changed; acquired land retained');
            engines.parkStorage.persistPark();
        }
    }
    function status(){
        var a=state.areaPlan,k=a&&a.intent&&engines.inventory.catalogKind(a.intent.type);
        return k&&a.p?'Investment: '+k.name+' | reserved district '+engines.coordinates.key(a.p)+' Z'+a.z:'';
    }
    function speculativeDistrictAllowed(){
        return !activeArea();
    }

    function strategicArea(available, candidates, budget){
        // Only after repeated failed searches in a functioning park, with a pending
        // real construction need and no already reserved district. Cash-only.
        var a = state.areaPlan || {};
        if (!speculativeDistrictAllowed() || !engines.moduleSettings.autoBuild() || !map.rides.some(function(r){
            return r.classification === 'ride' && r.status === 'open';
        }) || activeArea())return null;
        var affordable = available.filter(function(it){
            return engines.buildVolume.growthEligible(it, budget);
        });
        if (!affordable.length)return null;
        var cheapest = affordable.reduce(function(m, it){
            return Math.min(m, engines.constructionCosts.estimate(it.kind, it.design));
        }, Infinity), minRoom = engines.buildVolume.growthRoomMinimum(affordable);
        var shortlist = candidates.filter(function(c){
            var last = c.route[c.route.length - 1];
            return c.route.length > 0 && engines.coordinates.dist(c.root, last.p) >= 4 && last.sd === null && c.room >= Math.max(12, minRoom);
        }).slice(0, 12);
        for (var i = 0; i < shortlist.length; i++){
            var c = shortlist[i], last = c.route[c.route.length - 1];
            if (!engines.buildVolume.districtSpace(last.p, last.z) || !engines.buildVolume.growthLandingAllowed(affordable.every(function(it){
                return engines.buildVolume.waterOnlyTrack(it.kind);
            }), engines.mapSurvey.surface(engines.mapSurvey.elements(last.p.x, last.p.y)), last.z))continue;
            // Measure actual open, owned land or water deck, excluding planned corridor tiles
            // and existing nearby paths. A single remote but obstructed tile isn't a district.
            var survey = engines.workScheduler.workCell('district-survey:' + c.key), planned = c.route.map(function(t){
                return t.p;
            });
            if (survey.at === undefined){
                survey.at = 0;
                survey.room = 0;
                survey.nearPath = false;
            }
            while (survey.at < 81){
                engines.workScheduler.workCheck();
                var dx = Math.floor(survey.at / 9) - 4, dy = survey.at % 9 - 4, q = {x:last.p.x + dx, y:last.p.y + dy};
                if (Math.abs(dx) + Math.abs(dy) <= 3 && engines.pathGeometry.hasAnyPath(q, last.z))survey.nearPath = true;
                if (!engines.coordinates.contains(planned, q) && engines.buildVolume.districtSpace(q, last.z))survey.room++;
                survey.at++;
            }
            var room = survey.room;
            if (room < minRoom)continue;
            var contiguous = engines.workScheduler.workCell('district-connected:' + c.key);
            if (!contiguous.todo){
                contiguous.todo = [last.p];
                contiguous.seen = {};
                contiguous.seen[engines.coordinates.key(last.p)] = true;
                contiguous.head = 0;
                contiguous.room = 0;
            }
            while (contiguous.head < contiguous.todo.length){
                engines.workScheduler.workCheck();
                var u = contiguous.todo[contiguous.head++];
                if (!engines.coordinates.same(u, last.p))contiguous.room++;
                for (var d = 0; d < 4; d++){
                    var v = engines.coordinates.add(u, d), vk = engines.coordinates.key(v);
                    if (Math.abs(v.x - last.p.x) > 4 || Math.abs(v.y - last.p.y) > 4 || contiguous.seen[vk] || engines.coordinates.contains(planned, v) || !engines.buildVolume.districtSpace(v, last.z))continue;
                    contiguous.seen[vk] = true;
                    contiguous.todo.push(v);
                }
            }
            room = contiguous.room;
            if (room < minRoom)continue;
            var cap = isFinite(budget) ? Math.min(budget - cheapest * 1.15, Math.max(0, park.cash - engines.reserves.financeReserve(engines.parkAnalysis.analyse()))):Infinity;
            if (cap < c.route.length * 500 + c.route.reduce(function(n, t){
                return n + (t.trees ? t.trees.length * 500:0) + (t.terrain ? 800:0);
            }, 0))continue;
            state.trace.unshift('Strategic district: ' + room + ' clear owned tiles near ' + engines.coordinates.key(last.p) + ' | ' + c.route.length + ' connected path tiles; actual layout selected later');
            return {expansion:true, strategic:true, areaRoom:room, route:c.route, materials:c.m, key:c.key, budget:cap, score:95, label:'Open ' + engines.buildVolume.districtHeight(last.p, last.z) + ' expansion district (' + engines.coordinates.key(last.p) + ')'};
        }
        return null;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        activeArea: activeArea,
        usableRoom:usableRoom, matches:matches, touches:touches, conflict:conflict, destination:destination, focusBonus:focusBonus, reconcile:reconcile, status:status, alternative:alternative, adopt:adopt, reserveConflict:reserveConflict,
        speculativeDistrictAllowed: speculativeDistrictAllowed,
        strategicArea: strategicArea
    });
}
