/*
 * Autonomous Park AI v0.22.0 – terrain/clearance
 * Owns clearance responsibilities.
 * Explicit dependencies: mapSurvey, nativeObjects, parkState
 * Private variables and functions remain in this motor closure.
 */
function createClearanceMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var treeObjectCache;
    var treeObjectEpoch;
    var treeObjectTick;
    var treeObjectList;

    // 3D spatial envelope: only known vertical intervals can be shared. Native query remains authoritative.
    function terrainTop(g){
        return g.baseZ + (g.slope === 0 ? 0:(g.slope & 16) ? 32:16);
    }

    function treeMetadata(id){
        if (!Number.isInteger(id) || id < 0 || id >= 65535)return null;
        var now = date.ticksElapsed;
        if (treeObjectEpoch !== state.epoch || now < treeObjectTick || now - treeObjectTick >= 256){
            treeObjectCache = {};
            treeObjectList = null;
            treeObjectEpoch = state.epoch;
            treeObjectTick = now;
        }
        if (Object.prototype.hasOwnProperty.call(treeObjectCache, id))return treeObjectCache[id];
        var o = null, meta = null;
        try{
            if (typeof objectManager !== 'undefined' && typeof objectManager.getObject === 'function')o = objectManager.getObject('small_scenery', id);
            else {
                if (!treeObjectList){
                    treeObjectList = {};
                    engines.nativeObjects.objects('small_scenery').forEach(function(v){
                        if (v && Number.isInteger(v.index))treeObjectList[v.index] = v;
                    });
                }
                o = treeObjectList[id];
            }
            if (o && Number.isInteger(o.flags) && (o.flags & 0x10000000) !== 0)meta = {price:Number.isFinite(o.removalPrice) ? Math.max(0, o.removalPrice):500};
        }catch (e){
        }
        treeObjectCache[id] = meta;
        return meta;
    }

    function treeRemovalAllowed(g){
        return !!(g && g.hasOwnership && state.terrainWork && !park.getFlag('forbidTreeRemoval'));
    }

    function knownVolume(e){
        return !e.isGhost && Number.isFinite(e.baseZ) && Number.isFinite(e.clearanceZ) && e.clearanceZ > e.baseZ;
    }

    function clearableTree(e, g){
        return e.type === 'small_scenery' && knownVolume(e) && treeRemovalAllowed(g) && !!treeMetadata(e.object);
    }

    function airFree(es, z, height, strict){
        var g = null;
        return es.every(function(e){
            if (e.type === 'surface')return true;
            if (!knownVolume(e))return false;
            if (z + height <= e.baseZ || z >= e.clearanceZ)return true;
            if (strict || e.type !== 'small_scenery')return false;
            if (!g)g = engines.mapSurvey.surface(es);
            // A legal tree is a removable cost, not occupied building volume.
            // Query/execute still decides whether the particular action may clear it.
            return clearableTree(e, g);
        });
    }

    function volumeFree(p, z, height, groundOnly){
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        if (!g || !g.hasOwnership || z < terrainTop(g) || (g.waterHeight > 0 && z <= g.waterHeight))return false;
        if (groundOnly && (g.slope !== 0 || g.baseZ !== z || g.waterHeight > 0))return false;
        return airFree(es, z, height);
    }

    function freeGround(x, y, z){
        return volumeFree({x:x, y:y}, z, 32, true);
    }

    // Native SmallSceneryFlag::isTree is bit 28. Never infer identity from a
    // translated object name, or assume all small scenery is disposable.
    registerInitializer(108, function () {
        treeObjectCache = {};
    });

    registerInitializer(109, function () {
        treeObjectEpoch = -1;
    });

    registerInitializer(110, function () {
        treeObjectTick = -1;
    });

    registerInitializer(111, function () {
        treeObjectList = null;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        airFree: airFree,
        clearableTree: clearableTree,
        knownVolume: knownVolume,
        terrainTop: terrainTop,
        treeMetadata: treeMetadata,
        treeRemovalAllowed: treeRemovalAllowed
    });
}
