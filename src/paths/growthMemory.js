/*
 * Autonomous Park AI v0.22.0 – paths/growthMemory
 * Owns growth memory responsibilities.
 * Explicit dependencies: buildVolume, clearance, coordinates, entranceSeed, mapSurvey, parkState, pathGeometry, preparationPlanner, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createGrowthMemoryMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Destination-first 3D corridor search. No map mutation or native queries in planning.
    // Elevation is an EDGE height, not a tile height. A ramp changes by 16 world units;
    // it has exactly two usable edges and may only be continued in its own axis.
    // This phase performs more native tile reads per unit than ordinary scoring.
    // Yield after eight checkpoints even when the time clock still has room.
    function growthCheckpoint(){
        if (engines.workScheduler.planningWork && engines.workScheduler.planningWork.units >= 8)throw engines.workScheduler.WORK_YIELD;
        engines.workScheduler.workCheck();
    }

    function growthSegmentKey(p, z, sd){
        return engines.coordinates.key(p) + ':' + z + ':' + (sd === null ? 'flat':sd);
    }

    function growthSegmentBlocked(p, z, sd){
        var f = state.growthFailures && state.growthFailures[growthSegmentKey(p, z, sd)];
        return !!(f && f.until > state.cycles && f.tick + 32000 > date.ticksElapsed);
    }

    function rememberGrowthFailure(t, reason){
        var f = state.growthFailures || (state.growthFailures = {}), k = growthSegmentKey(t.p, t.z, t.sd);
        f[k] = {until:state.cycles + 24, tick:date.ticksElapsed, reason:reason};
        var keys = Object.keys(f);
        if (keys.length > 256)keys.sort(function(a, b){
            return f[a].tick - f[b].tick;
        }).slice(0, keys.length - 256).forEach(function(k){
            delete f[k];
        });
    }

    function growthRoot(p){
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es), e = engines.pathGeometry.pathElement(p, p.z);
        if (!e || !g || !g.hasOwnership && !engines.buildVolume.rightsTrackVolume(g, e.baseZ,e.slopeDirection===null?32:48) || e.isGhost || e.isQueue || typeof e.edges !== 'number' || !e.edges)return null;
        var modern = Number.isInteger(e.surfaceObject) && e.surfaceObject >= 0 && e.surfaceObject < 65535 && Number.isInteger(e.railingsObject) && e.railingsObject >= 0 && e.railingsObject < 65535;
        if (!modern && !(Number.isInteger(e.object) && e.object >= 0 && e.object < 65535))return null;
        return {p:{x:p.x, y:p.y}, z:e.baseZ, sd:e.slopeDirection, edges:e.edges, m:modern ? {z:e.baseZ, object:e.surfaceObject, railings:e.railingsObject, flags:0}:{z:e.baseZ, object:e.object, railings:0, flags:2}};
    }

    function growthStart(r, d){
        return !(r.edges & (1 << d)) ? engines.entranceSeed.edgeHeight({baseZ:r.z, slopeDirection:r.sd}, d):null;
    }

    function growthStep(prev, d, inZ, c){
        return {p:engines.coordinates.add(prev, d), prev:prev, d:d, z:inZ + (c < 0 ? - 16:0), sd:c === 0 ? null:c > 0 ? d:engines.coordinates.rev(d), inZ:inZ, endZ:inZ + c * 16};
    }

    function growthTreeObject(id){
        return !!engines.clearance.treeMetadata(id);
    }

    function matchesTreeStep(e, a){
        return !!(e && e.type === 'small_scenery' && !e.isGhost && growthTreeObject(e.object) && e.object === a.args.object && e.quadrant === a.args.quadrant && e.baseZ === a.args.z);
    }

    function pathTreeSteps(t){
        if (!state.terrainWork || state.profile === 0 || park.getFlag('forbidTreeRemoval'))return [];
        var es = engines.mapSurvey.elements(t.p.x, t.p.y), g = engines.mapSurvey.surface(es), height = t.sd === null ? 32:48;
        if (!g || !g.hasOwnership || g.waterHeight || g.slope !== 0 || engines.clearance.airFree(es, t.z, height, true))return [];
        var prep = engines.preparationPlanner.prepTile(t.p, g.baseZ, growthTreeObject);
        if (!prep || prep.steps.some(function(a){
            return a.action !== 'smallsceneryremove';
        }))return [];
        return prep.steps.filter(function(a){
            return es.some(function(e){
                return matchesTreeStep(e, a) && e.baseZ < t.z + height && e.clearanceZ > t.z;
            });
        });
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        growthCheckpoint: growthCheckpoint,
        growthRoot: growthRoot,
        growthSegmentBlocked: growthSegmentBlocked,
        growthStart: growthStart,
        growthStep: growthStep,
        growthTreeObject: growthTreeObject,
        matchesTreeStep: matchesTreeStep,
        pathTreeSteps: pathTreeSteps,
        rememberGrowthFailure: rememberGrowthFailure
    });
}
