/*
 * Autonomous Park AI v0.22.0 – paths/growthSearch
 * Owns growth search responsibilities.
 * Explicit dependencies: buildVolume, coordinates, entranceSeed, expansionGeometry, growthMemory, mapSurvey, parkState, portalTerrain, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createGrowthSearchMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var GROWTH_PATH_ESTIMATE;

    function growthFits(t, planned){
        if (engines.coordinates.contains(planned, t.p))return false;
        var es = engines.mapSurvey.elements(t.p.x, t.p.y), from = engines.mapSurvey.elements(t.prev.x, t.prev.y), g = engines.mapSurvey.surface(es), trees = engines.growthMemory.pathTreeSteps(t);
        if (!engines.expansionGeometry.expansionPath(t.p, t.z, t.sd, t.prev, planned, null, true, trees))return false;
        if (trees.length)t.trees = trees; else delete t.trees;
        if (!engines.expansionGeometry.expansionSeamClear(t, from, es))return false;
        // A planned predecessor need not exist yet, but an actual path root
        // must be the one the native neighbour lookup can connect to.
        if (from.some(function(e){
            return e.type === 'footpath' && engines.entranceSeed.edgeHeight(e, t.d) === t.inZ;
        }) && !engines.expansionGeometry.expansionSource(t, from))return false;
        if (!engines.portalTerrain.pathSurfaceFits(g, t.z, t.sd)){
            t.terrain = engines.portalTerrain.portalTerrainPlan(t.p, t.z, t.sd, es);
            if (!t.terrain)return false;
        }else delete t.terrain;
        return true;
    }

    // Verify contiguous developable surface, not just a count of unrelated clear tiles.
    function growthRoom(pt, z, route, minRoom, allowUnderground){
        if (!engines.buildVolume.growthDistrictSpace(pt, z, allowUnderground))return 0;
        var planned = route || [], seen = {}, todo = [pt], head = 0, room = 0;
        seen[engines.coordinates.key(pt)] = true;
        while (head < todo.length){
            var p = todo[head++];
            if (!engines.coordinates.same(p, pt)){
                if (engines.coordinates.contains(planned, p))continue;
                room++;
            }
            for (var d = 0; d < 4; d++){
                var n = engines.coordinates.add(p, d), k = engines.coordinates.key(n);
                if (seen[k] || Math.abs(n.x - pt.x) > 4 || Math.abs(n.y - pt.y) > 4)continue;
                seen[k] = true;
                if (engines.buildVolume.growthDistrictSpace(n, z, allowUnderground) && !engines.coordinates.contains(planned, n))todo.push(n);
            }
        }
        return room >= minRoom ? room:0;
    }

    // planning allowance per segment; native quote and actual cumulative cap still authoritative
    function quickGrowth(roots, range, minRoom, cap, onlyWater, accept){
        var w = engines.workScheduler.workCell('quick-growth-v220:' + !!onlyWater);
        if (w.done)return null;
        for (var i = w.i || 0; i < roots.length; i++){
            w.i = i;
            var r = roots[i];
            for (var j = w.j || 0; j < r.dirs.length; j++){
                w.j = j;
                var d = r.dirs[j], z = engines.growthMemory.growthStart(r, d), route = w.route || (w.route = []);
                if (z !== null){
                    for (var n = route.length + 1; n <= Math.min(6, range); n++){
                        engines.growthMemory.growthCheckpoint();
                        var prev = route.length ? route[route.length - 1].p:r.p, t = engines.growthMemory.growthStep(prev, d, z, 0);
                        if (!growthFits(t, [r.p].concat(route.map(function(x){
                            return x.p;
                        }))))break;
                        route.push(t);
                        var g = engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x, t.p.y));
                        if (!engines.buildVolume.growthLandingAllowed(onlyWater, g, z))continue;
                        var tag = engines.coordinates.key(r.p) + ':' + r.z + '>' + engines.coordinates.key(t.p) + ':' + z;
                        if (state.expansionBlocked[tag] > state.cycles)continue;
                        var room = growthRoom(t.p, z, [r.p].concat(route.slice(0, - 1).map(function(x){
                            return x.p;
                        })), minRoom);
                        var treeCount = route.reduce(function(c, x){
                            return c + (x.trees ? x.trees.length:0);
                        }, 0), portalCount = route.filter(function(x){
                            return !!x.terrain;
                        }).length;
                        if (!room || treeCount > 8 || portalCount > 6 || engines.expansionProject.routeCost(route) > cap)continue;
                        // Validate the retained prefix against CURRENT map before execution.
                        var live = engines.growthMemory.growthRoot({x:r.p.x, y:r.p.y, z:r.z}), checked = [], planned = [r.p];
                        if (!live || engines.growthMemory.growthStart(live, d) !== z)break;
                        var valid = route.every(function(x){
                            var t = Object.assign({}, x);
                            if (!growthFits(t, planned))return false;
                            checked.push(t);
                            planned.push(t.p);
                            return true;
                        });
                        if (!valid)break;
                        var refreshedTrees = checked.reduce(function(c, x){
                            return c + (x.trees ? x.trees.length:0);
                        }, 0), refreshedPortals = checked.filter(function(x){
                            return !!x.terrain;
                        }).length;
                        if (refreshedTrees > 8 || refreshedPortals > 6 || engines.expansionProject.routeCost(checked) > cap)continue;
                        var candidate={expansion:true, strategic:true, areaRoom:room, route:checked, materials:live.m, key:tag, budget:cap, score:state.profile === 2 ? 220:160, label:(g.waterHeight > 0 ? 'Water deck':'Local') + ' quick growth (' + engines.coordinates.key(t.p) + ')'};
                        var result=accept?accept(candidate):candidate;
                        if(result)return result;
                    }
                }
                w.route = [];
                w.j = j + 1;
            }
            w.j = 0;
            w.i = i + 1;
        }
        w.done = true;
        return null;
    }

    // Cheap same-level corridor before the expensive multi-height search. A
    // one-tile extension is useful only when it opens contiguous new room.
    registerInitializer(428, function () {
        GROWTH_PATH_ESTIMATE = 300;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get GROWTH_PATH_ESTIMATE() { return GROWTH_PATH_ESTIMATE; },
        growthFits: growthFits,
        growthRoom: growthRoom,
        quickGrowth: quickGrowth
    });
}
