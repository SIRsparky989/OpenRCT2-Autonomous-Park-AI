/*
 * Autonomous Park AI v0.22.0 – paths/entranceSeed
 * Owns entrance seed responsibilities.
 * Explicit dependencies: buildVolume, config, coordinates, expansionGeometry, mapSurvey, moduleSettings, nativeObjects, parkAnalysis, parkState, reserves
 * Private variables and functions remain in this motor closure.
 */
function createEntranceSeedMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var LAND_SLOPE_DIR;

    function edgeHeight(e, d){
        if (!e || e.isQueue || e.isGhost)return null;
        var sd = e.slopeDirection;
        if (sd === null)return e.baseZ;
        if (sd === d)return e.baseZ + 16;
        if (sd === engines.coordinates.rev(d))return e.baseZ;
        return null;
    }

    function parkGateAt(p){
        var es = engines.mapSurvey.elements(p.x, p.y);
        for (var i = 0; i < es.length; i++){
            var e = es[i];
            if (e.type !== 'entrance' || e.isGhost || e.sequence !== 0 || !Number.isInteger(e.direction) || e.direction < 0 || e.direction > 3 || !Number.isFinite(e.baseZ))continue;
            var legacy = Number.isInteger(e.footpathObject) && e.footpathObject >= 0 && e.footpathObject < 65535, modern = Number.isInteger(e.footpathSurfaceObject) && e.footpathSurfaceObject >= 0 && e.footpathSurfaceObject < 65535;
            if (!legacy && !modern)continue;
            var d = e.direction;
            // Native park entrance centre and two side pieces, in the engine's exact orientation.
            function side(delta, seq){
                var q = engines.coordinates.add(p, (d + delta + 4) % 4);
                return engines.mapSurvey.elements(q.x, q.y).some(function(t){
                    return t.type === 'entrance' && !t.isGhost && t.sequence === seq && t.direction === d && t.baseZ === e.baseZ && t.object === e.object && t.footpathObject === e.footpathObject && t.footpathSurfaceObject === e.footpathSurfaceObject;
                });
            }
            if (!side( - 1, 1) || !side(1, 2))continue;
            return {p:{x:p.x, y:p.y}, d:d, z:e.baseZ, object:e.object, path:e.footpathObject, surface:e.footpathSurfaceObject};
        }
        return null;
    }

    function sameGate(g){
        var live = parkGateAt(g.p);
        return !!(live && live.d === g.d && live.z === g.z && live.object === g.object && live.path === g.path && live.surface === g.surface);
    }

    function seedMaterials(g){
        if (Number.isInteger(g.path) && g.path >= 0 && g.path < 65535){
            if (engines.nativeObjects.objects('footpath').some(function(o){
                return o && o.index === g.path;
            }))return {object:g.path, railings:0, flags:2};
        }
        var normal = engines.nativeObjects.objects('footpath_surface').filter(function(o){
            return o && Number.isInteger(o.index) && o.index >= 0 && o.index < 65535 && !(o.flags & 8) && !(o.flags & 4);
        });
        var rails = engines.nativeObjects.objects('footpath_railings').filter(function(o){
            return o && Number.isInteger(o.index) && o.index >= 0 && o.index < 65535;
        });
        if (!normal.length || !rails.length)return null;
        var preferred = normal.filter(function(o){
            return o.index === g.surface;
        })[0] || normal[0];
        return {object:preferred.index, railings:rails[0].index, flags:0};
    }

    function seedEntrancePlan(g, budget){
        if (!g || !engines.moduleSettings.autoBuild() || !sameGate(g))return null;
        var first = engines.coordinates.add(g.p, g.d), firstEs = engines.mapSurvey.elements(first.x, first.y), ground = engines.mapSurvey.surface(firstEs);
        // Never replace an existing path, even if it is sloped, a queue or unowned.
        if (!ground || !ground.hasOwnership || firstEs.some(function(e){
            return e.type === 'footpath' && Math.abs(e.baseZ - g.z) < 32;
        }))return null;
        var mat = seedMaterials(g);
        if (!mat){
            state.trace.unshift('Entrance access: no compatible loaded path surface / railings');
            return null;
        }
        var id = 'gate:' + engines.coordinates.key(g.p) + ':' + g.z;
        if (state.expansionBlocked[id] > state.cycles)return null;
        // A small bounded path search from the inward side of the actual gate.
        // Prefer natural ground and a useful flat landing; stop after a short foundation.
        var max = [3, 4, 5][state.profile], todo = [{p:g.p, d:g.d, endZ:g.z, sd:null, route:[]}], head = 0, best = null, seen = {}, straight = [];
        for (var si = 1; si <= 3; si++){
            var q = engines.coordinates.add(g.p, g.d, si), prev = si === 1 ? g.p:engines.coordinates.add(g.p, g.d, si - 1);
            if (!engines.expansionGeometry.expansionPath(q, g.z, null, prev, straight.map(function(t){
                return t.p;
            }), si === 1 ? g:null))break;
            straight.push({p:q, prev:prev, d:g.d, z:g.z, sd:null, inZ:g.z, endZ:g.z});
        }
        if (straight.length === 3 && engines.config.DIRS.some(function(_, d){
            var q = engines.coordinates.add(straight[2].p, d);
            return !engines.coordinates.contains(straight.map(function(t){
                return t.p;
            }), q) && engines.buildVolume.districtSpace(q, g.z);
        }))best = {route:straight, score:99};
        while (!best || best.score < 99){
            if (head >= todo.length || head >= 40)break;
            var n = todo[head++];
            if (n.route.length && n.sd === null){
                var room = 0;
                engines.config.DIRS.forEach(function(_, d){
                    var q = engines.coordinates.add(n.p, d);
                    if (!engines.coordinates.same(q, g.p) && !engines.coordinates.contains(n.route.map(function(t){
                        return t.p;
                    }), q) && engines.buildVolume.districtSpace(q, n.endZ))room++;
                });
                var score = Math.min(n.route.length, 3) * 10 + room * 3 - n.route.filter(function(t){
                    return t.sd !== null;
                }).length * 5 - Math.max(0, n.route.length - 3) * 2;
                if (room && (!best || score > best.score))best = {route:n.route, score:score};
                if (n.route.length >= 3 && room >= 2){
                    best = {route:n.route, score:99};
                    break;
                }
            }
            if (n.route.length >= max)continue;
            for (var d = 0; d < 4; d++){
                if (!n.route.length && d !== g.d || n.route.length && (d === engines.coordinates.rev(n.d) || n.sd !== null && d !== n.d))continue;
                var q = engines.coordinates.add(n.p, d), planned = n.route.map(function(t){
                    return t.p;
                });
                if (engines.coordinates.same(q, g.p) || engines.coordinates.contains(planned, q))continue;
                for (var ci = 0; ci < 3; ci++){
                    var c = [0, 1, - 1][ci], z = n.endZ + (c < 0 ? - 16:0), sd = c === 0 ? null:c > 0 ? d:engines.coordinates.rev(d), endZ = n.endZ + c * 16, k = engines.coordinates.key(q) + ':' + endZ + ':' + d + ':' + sd;
                    if (seen[k] || !engines.expansionGeometry.expansionPath(q, z, sd, n.p, planned, n.route.length ? null:g))continue;
                    seen[k] = true;
                    todo.push({p:q, d:d, endZ:endZ, sd:sd, route:n.route.concat([{p:q, prev:n.p, d:d, z:z, sd:sd, inZ:n.endZ, endZ:endZ}])});
                }
            }
        }
        if (!best){
            state.trace.unshift('Entrance access: no safe owned route from ' + engines.coordinates.key(g.p));
            return null;
        }
        var cap = isFinite(budget) ? Math.min(budget, Math.max(0, park.cash - engines.reserves.financeReserve(engines.parkAnalysis.analyse())), 4000):Infinity;
        if (cap < best.route.length * 120)return null;
        state.trace.unshift('Foundation: verified park entrance ' + engines.coordinates.key(g.p) + ' | ' + best.route.length + ' useful inward path tiles');
        return {expansion:true, seedGate:g, route:best.route, materials:mat, key:id, budget:cap, score:285, label:'Build entrance access path (' + best.route.length + ' tiles)'};
    }

    // Park Expansion Engine. Search states use tile XY, edge height (world Z), and slope direction.
    // Never edit terrain directly. Native game actions quote and validate every segment.
    registerInitializer(387, function () {
        LAND_SLOPE_DIR = {3:2,6:3,9:1,12:0};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        edgeHeight: edgeHeight,
        parkGateAt: parkGateAt,
        sameGate: sameGate,
        seedEntrancePlan: seedEntrancePlan
    });
}
