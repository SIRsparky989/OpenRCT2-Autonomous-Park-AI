/*
 * Autonomous Park AI v0.22.0 – maintenance/pathCleanup
 * Owns path cleanup responsibilities.
 * Explicit dependencies: actionGateway, assetOwnership, coordinates, mapSurvey, parkState, parkStorage, pathGeometry, runtimeJobs, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createPathCleanupMotor(engines, registerInitializer) {
    "use strict";

    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function pathRemovalReason(a){
        if (a.foundation || a.infrastructure)return 'permanent park access';
        if (!a.orphan)return 'not orphaned';
        var es = engines.mapSurvey.elements(a.p.x, a.p.y), e = es.filter(function(t){
            return t.type === 'footpath' && !t.isGhost && t.baseZ === a.z;
        })[0], g = engines.mapSurvey.surface(es);
        if (!g || !g.hasOwnership || g.parkFences)return 'unowned land or fence';
        if (!e)return 'path absent';
        if (e.isQueue !== a.queue || e.object !== a.object || e.surfaceObject !== a.surface || e.railingsObject !== a.rail || (a.slope !== undefined ? a.slope !== e.slopeDirection:e.slopeDirection !== null))return 'path identity changed';
        if (e.isBlockedByVehicle)return 'blocked by vehicle';
        var high = typeof e.clearanceZ === 'number' && e.clearanceZ > e.baseZ ? e.clearanceZ:e.baseZ + (e.slopeDirection === null ? 32:48);
        // Safely separated objects at other elevations are not part of this removal. Protect all overlapping/unknown elements.
        if (es.some(function(t){
            if (t.type === 'surface' || t === e)return false;
            if (t.type === 'footpath' && t.baseZ === a.z)return true;
            return t.isGhost || typeof t.baseZ !== 'number' || typeof t.clearanceZ !== 'number' || t.clearanceZ <= t.baseZ || !(t.clearanceZ <= a.z || t.baseZ >= high);
        }))return 'overlapping or unknown tile element';
        if (e.isQueue && e.ride != null && e.ride !== 65535 && engines.assetOwnership.findRide(e.ride))return 'live ride queue';
        if (typeof e.edges !== 'number')return 'path links unavailable';
        var neighbours = 0, adjacent = 0;
        function level(t, d){
            if (t.slopeDirection === null)return t.baseZ;
            if (t.slopeDirection === d)return t.baseZ + 16;
            if (t.slopeDirection === engines.coordinates.rev(d))return t.baseZ;
            return null;
        }
        for (var d = 0; d < 4; d++){
            var n = engines.coordinates.add(a.p, d), ns = engines.mapSurvey.elements(n.x, n.y), edge = !!(e.edges & (1 << d)), height = level(e, d);
            if (ns.some(function(t){
                return !t.isGhost && (t.type === 'entrance' && t.baseZ === a.z && (!a.queue || edge) || t.type === 'track' && edge && t.baseZ === a.z);
            }))return 'adjacent live entrance or shop';
            if (ns.some(function(t){
                return !t.isGhost && t.type === 'footpath' && Math.abs(t.baseZ - a.z) <= 16;
            }))adjacent++;
            if (ns.some(function(t){
                return !t.isGhost && t.type === 'footpath' && height !== null && height === level(t, engines.coordinates.rev(d)) && (edge || typeof t.edges !== 'number' || (t.edges & (1 << engines.coordinates.rev(d))));
            }))neighbours++;
        }
        if (neighbours > 1)return 'connected through path';
        if (e.isWide && adjacent > 1)return 'wide connected path';
        if (['guest', 'staff'].some(function(type){
            return map.getAllEntities(type).some(function(peep){
                return typeof peep.x !== 'number' || typeof peep.y !== 'number' || engines.coordinates.dist(a.p, {x:Math.floor(peep.x / 32), y:Math.floor(peep.y / 32)}) <= 1;
            });
        }))return 'guest or staff nearby';
        return null;
    }

    function pathRemovable(a){
        return pathRemovalReason(a) === null;
    }

    // One shared post-demolition transaction for failures and retired rides.
    // Peel verified leaves, never disconnected-looking through routes. Each
    // action is independently quoted, revalidated, verified and persisted.
    function cleanReleased(id,active,event,done){
        var removed=0,rejected={},blocks={},finished=false,generation=state.generation;
        var keys=Object.keys(state.ownedPaths).filter(function(k){var a=state.ownedPaths[k];return a.id===id&&a.orphan;});
        keys.sort(function(a,b){return Number(!!state.ownedPaths[b].queue)-Number(!!state.ownedPaths[a].queue);});
        function report(){
            if(finished||generation!==state.generation)return;finished=true;
            var left=keys.filter(function(k){return !!state.ownedPaths[k];}).length;
            var note=Object.keys(blocks).map(function(k){return k+': '+blocks[k];}).join('; ');
            event('PATH CLEANUP',removed+' removed; '+left+' protected / queued'+(note?' | '+note:''));
            engines.parkStorage.persistPark();
            done({removed:removed,left:left,detail:note});
        }
        function onward(){
            if(engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation=nextLeaf;else nextLeaf();
        }
        function nextLeaf(){
            if(!active()||!state.pathCleanup||removed>=32)return report();
            engines.mapSurvey.tileCache=null;
            blocks={};var candidate=null;
            for(var i=0;i<keys.length;i++){
                var k=keys[i],a=state.ownedPaths[k];if(!a)continue;
                if(!engines.pathGeometry.pathElement(a.p,a.z)){
                    delete state.ownedPaths[k];delete state.anchorCache[k];continue;
                }
                var why=rejected[k]||pathRemovalReason(a);
                if(!why){candidate={k:k,a:a};break;}
                blocks[why]=(blocks[why]||0)+1;
            }
            if(!candidate)return report();
            var a=candidate.a,k=candidate.k,args={x:a.p.x*32,y:a.p.y*32,z:a.z};
            function safe(){
                engines.mapSurvey.tileCache=null;
                return active()&&state.pathCleanup&&state.ownedPaths[k]===a&&pathRemovable(a);
            }
            function reject(why){rejected[k]=why;onward();}
            try{context.queryAction('footpathremove',args,function(q){
                if(!active())return report();
                if(!safe()||!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isFinite(q.cost)||q.cost>park.cash)))return reject('native quote rejected / protected');
                try{context.executeAction('footpathremove',args,function(r){
                    engines.mapSurvey.tileCache=null;
                    if(!active())return report();
                    if(!engines.actionGateway.validResult(r)||engines.pathGeometry.pathElement(a.p,a.z))return reject('native removal not verified');
                    delete state.ownedPaths[k];delete state.anchorCache[k];delete state.anchorCache[engines.coordinates.key(a.p)];removed++;state.actions++;
                    engines.parkStorage.persistPark();event('PATH REMOVED',k);onward();
                });}catch(e){reject('native removal error');}
            });}catch(e){reject('native quote error');}
        }
        nextLeaf();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        pathRemovable: pathRemovable,
        pathRemovalReason: pathRemovalReason,
        cleanReleased:cleanReleased
    });
}
