/*
 * Autonomous Park AI v0.22.0 – paths/pathGeometry
 * Owns path geometry responsibilities.
 * Explicit dependencies: buildVolume, clearance, coordinates, mapSurvey, nativeObjects, topLevel
 * Private variables and functions remain in this motor closure.
 */
function createPathGeometryMotor(engines, registerInitializer) {
    "use strict";

    function pathElement(p, z) {
        var es = engines.mapSurvey.elements(p.x, p.y);
        for (var i = 0; i < es.length; i++) if (es[i].type === 'footpath' && !es[i].isGhost && es[i].baseZ === z) return es[i];
        return null;
    }

    function normal(p, z) {
        return engines.mapSurvey.flatPath(engines.mapSurvey.elements(p.x, p.y), true, z);
    }

    function empty(p, z) {
        return engines.buildVolume.stationSpace(p, z);
    }

    // Normal access can continue across legal elevated construction rights. Gates,
    // stations, queue tiles and shop/flat footprints still require full ownership.
    function pathSpace(p, z, queue){
        if (engines.buildVolume.stationSpace(p, z))return true;
        if (queue)return false;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        return !!(engines.buildVolume.rightsTrackVolume(g, z,32) && engines.topLevel.ceilingAllowed(z,32,true) &&
        (!park.getFlag('forbidHighConstruction') || z + 32 - g.baseZ <= 144) && engines.clearance.airFree(es, z, 32));
    }

    function hasAnyPath(p, z) {
        return engines.mapSurvey.elements(p.x, p.y).some(function(e){
            return e.type === 'footpath' && (z === undefined || Math.abs(e.baseZ - z) < 16);
        });
    }

    function linked(a, b, d, z) {
        var p = pathElement(a, z), q = pathElement(b, z);
        return !!(p && q && (p.edges & (1 << d)) && (q.edges & (1 << engines.coordinates.rev(d))));
    }

    // Reject parallel/extra connections, stacked paths and any new 2x2 square (including queues).
    function safePath(p, z, previous, planned, allowRights) {
        if (!pathSpace(p, z, !allowRights))return false;
        function occupied(t){
            return hasAnyPath(t, z) || planned.some(function(q){
                return engines.coordinates.same(q, t);
            });
        }
        for (var d = 0; d < 4; d++) {
            var n = engines.coordinates.add(p, d);
            if (occupied(n) && !engines.coordinates.same(n, previous))return false;
            if (engines.mapSurvey.elements(n.x, n.y).some(function(e){
                return e.type === 'entrance' && Math.abs(e.baseZ - z) < 16;
            }))return false;
        }
        for (var dx = - 1; dx <= 0; dx++)for (var dy = - 1; dy <= 0; dy++){
            var complete = true;
            for (var ix = 0; ix < 2; ix++)for (var iy = 0; iy < 2; iy++){
                var t = {x:p.x + dx + ix, y:p.y + dy + iy};
                if (!engines.coordinates.same(t, p) && !occupied(t))complete = false;
            }
            if (complete)return false;
        }
        return true;
    }

    function materials(a) {
        if (a.flags === 2)return {object:a.object, railings:0, flags:3};
        var all = engines.nativeObjects.objects('footpath_surface');
        for (var i = 0; i < all.length; i++)if (all[i] && ((all[i].flags & 8) !== 0) && !(all[i].flags & 4))return {object:all[i].index, railings:a.railings, flags:1};
        return null;
    }

    function pathArgs(p, z, m) {
        return {x:p.x * 32, y:p.y * 32, z:z, object:m.object, railingsObject:m.railings, direction:255, slopeType:0, slopeDirection:0, constructFlags:m.flags};
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        empty: empty,
        hasAnyPath: hasAnyPath,
        linked: linked,
        materials: materials,
        normal: normal,
        pathArgs: pathArgs,
        pathElement: pathElement,
        pathSpace: pathSpace,
        safePath: safePath
    });
}
