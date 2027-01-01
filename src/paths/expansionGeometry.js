/*
 * Autonomous Park AI v0.22.0 – paths/expansionGeometry
 * Owns expansion geometry responsibilities.
 * Explicit dependencies: buildVolume, clearance, coordinates, entranceSeed, growthMemory, mapSurvey, pathGeometry, portalTerrain, topLevel
 * Private variables and functions remain in this motor closure.
 */
function createExpansionGeometryMotor(engines, registerInitializer) {
    "use strict";

    function expansionPath(p, z, sd, prev, planned, gate, allowPortal, treeSteps){
        if (!engines.mapSurvey.inside(p.x, p.y) || !engines.topLevel.ceilingAllowed(z,sd===null?32:48,true) || engines.growthMemory.growthSegmentBlocked(p, z, sd))return false;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es), height = sd === null ? 32:48;
        if (!g || (!g.hasOwnership && !engines.buildVolume.rightsTrackVolume(g, z,height)) || !engines.clearance.airFree(engines.clearance.treeRemovalAllowed(g) && treeSteps && treeSteps.length ? es.filter(function(e){
            return !treeSteps.some(function(a){
                return engines.growthMemory.matchesTreeStep(e, a);
            });
        }):es, z, height))return false;
        var water = g.waterHeight || 0;
        if (water > 0 && z < water)return false;
        if (park.getFlag('forbidHighConstruction') && z + height - g.baseZ > 144)return false;
        if (!engines.portalTerrain.pathSurfaceFits(g, z, sd) && !(allowPortal && engines.portalTerrain.portalTerrainPlan(p, z, sd, es)))return false;
        function occupied(t){
            return engines.mapSurvey.elements(t.x, t.y).some(function(e){
                return e.type === 'footpath' && Math.abs(e.baseZ - z) < 16;
            }) || engines.coordinates.contains(planned, t);
        }
        var extra = 0;
        for (var d = 0; d < 4; d++){
            var q = engines.coordinates.add(p, d), eh = sd === null ? z:sd === d ? z + 16:sd === engines.coordinates.rev(d) ? z:null;
            if (!engines.coordinates.same(q, prev) && engines.coordinates.contains(planned, q))return false;
            if (eh === null)continue;
            var ns = engines.mapSurvey.elements(q.x, q.y);
            var adjoining = ns.filter(function(e){
                return e.type === 'footpath' && !e.isGhost && (e.slopeDirection === null ? e.baseZ:e.slopeDirection === engines.coordinates.rev(d) ? e.baseZ + 16:e.slopeDirection === d ? e.baseZ:null) === eh;
            });
            if (!engines.coordinates.same(q, prev) && adjoining.length){
                if (adjoining.some(function(e){
                    return e.isQueue;
                }))return false;
                if (++extra > 1)return false;
            }
            if (ns.some(function(e){
                return e.type === 'entrance' && !e.isGhost && e.baseZ === eh;
            }) && !(gate && engines.coordinates.same(q, gate.p) && engines.coordinates.same(prev, gate.p) && engines.entranceSeed.sameGate(gate)))return false;
        }
        for (var dx = - 1; dx <= 0; dx++)for (var dy = - 1; dy <= 0; dy++){
            var ok = true;
            for (var i = 0; i < 2; i++)for (var j = 0; j < 2; j++){
                var q = {x:p.x + dx + i, y:p.y + dy + j};
                if (!engines.coordinates.same(q, p) && !occupied(q))ok = false;
            }
            if (ok)return false;
        }
        return true;
    }

    // Native bridge construction passes the direction from the preceding tile.
    // Avoid obstructed seams instead of using that action to remove existing walls.
    function expansionWall(es, d, z0, z1){
        return es.some(function(e){
            return e.type === 'wall' && !e.isGhost && e.direction === d && (!Number.isFinite(e.baseZ) || !Number.isFinite(e.clearanceZ) || e.baseZ < z1 && e.clearanceZ > z0);
        });
    }

    function expansionSeamClear(t, from, to){
        var lo = Math.min(t.z, t.inZ - 16), hi = Math.max(t.z + (t.sd === null ? 32:48), t.inZ + 48);
        return !expansionWall(from, t.d, lo, hi) && !expansionWall(to, engines.coordinates.rev(t.d), lo, hi);
    }

    // Read fresh tile elements, never planning-cache wrappers: native insertion
    // can relocate the tile block, even in a synchronous action callback.
    function expansionLive(p){
        return engines.mapSurvey.inside(p.x, p.y) ? map.getTile(p.x, p.y).elements:[];
    }

    function expansionSource(t, es){
        // Native connection lookup stops at the first path whose base is the
        // incoming height (or one step below it). A lower incompatible path
        // can shadow the intended upper path; do not select a different one.
        for (var i = 0; i < es.length; i++){
            var e = es[i];
            if (e.type === 'footpath' && (e.baseZ === t.inZ || e.baseZ === t.inZ - 16))
            return !e.isGhost && !e.isQueue && engines.entranceSeed.edgeHeight(e, t.d) === t.inZ ? e:null;
        }
        return null;
    }

    function expansionPiece(t, es){
        return es.filter(function(e){
            return e.type === 'footpath' && !e.isGhost && !e.isQueue && e.baseZ === t.z && e.slopeDirection === t.sd;
        })[0] || null;
    }

    function expansionArgs(t, m){
        var a = engines.pathGeometry.pathArgs(t.p, t.z, m);
        a.direction = t.d;
        a.slopeType = t.sd === null ? 0:1;
        a.slopeDirection = t.sd === null ? 0:t.sd;
        return a;
    }

    function expansionLinkState(t, gate){
        var to = expansionLive(t.p), from = expansionLive(t.prev), e = expansionPiece(t, to), prev = gate ? null:expansionSource(t, from);
        var seam = expansionSeamClear(t, from, to), shape = !!(e && engines.entranceSeed.edgeHeight(e, engines.coordinates.rev(t.d)) === t.inZ), source = gate ? engines.entranceSeed.sameGate(gate):!!prev;
        var linked = !!(shape && source && seam && (e.edges & (1 << engines.coordinates.rev(t.d))) && (gate || prev.edges & (1 << t.d)));
        return {linked:linked, piece:e, prev:prev, shape:shape, source:source, seam:seam,
            detail:'from ' + engines.coordinates.key(t.prev) + ' edge ' + t.d + ' Z ' + t.inZ + ' mask ' + (prev ? prev.edges:gate ? 'gate':'missing') + ' | to ' + engines.coordinates.key(t.p) + ' edge ' + engines.coordinates.rev(t.d) + ' Z ' + t.z + ' slope ' + (e ? e.slopeDirection:'missing') + ' mask ' + (e ? e.edges:'missing') + (seam ? '':' | wall at seam')};
    }

    function expansionLink(t){
        return expansionLinkState(t, null).linked;
    }

    function landingScore(p, z){
        var count = 0;
        for (var dx = - 4; dx <= 4; dx++)for (var dy = - 4; dy <= 4; dy++)if (engines.buildVolume.stationSpace({x:p.x + dx, y:p.y + dy}, z))count++;
        return count;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        expansionArgs: expansionArgs,
        expansionLink: expansionLink,
        expansionLinkState: expansionLinkState,
        expansionLive: expansionLive,
        expansionPath: expansionPath,
        expansionSeamClear: expansionSeamClear,
        expansionSource: expansionSource,
        expansionWall: expansionWall
    });
}
