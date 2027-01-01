/*
 * Autonomous Park AI v0.22.0 – terrain/portalTerrain
 * Owns portal terrain responsibilities.
 * Explicit dependencies: clearance, coordinates, mapSurvey, parkState, topLevel, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createPortalTerrainMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var PORTAL_SLOPES;

    function pathSurfaceFits(g, z, sd){
        if (!g || !Number.isFinite(g.baseZ) || !Number.isInteger(g.slope))return false;
        var height = sd === null ? 32:48;
        if (g.baseZ >= z + height)return true;
        var bits = g.slope & 15, raised = sd === null ? 0:PORTAL_SLOPES[sd], missing = 15 ^ bits;
        var diagonal = g.slope & 16 && [1, 2, 4, 8].indexOf(missing) >= 0 ? ((missing << 2) | (missing >> 2)) & 15:0;
        for (var i = 0; i < 4; i++){
            var b = 1 << i, h = g.baseZ + (bits & b ? 16:0) + (diagonal & b ? 16:0);
            if (h > z + 32 || (!(raised & b) && h > z))return false;
        }
        return true;
    }

    function portalOccupied(p){
        var w = engines.workScheduler.planningWork;
        if (w && w.portalOccupancy){
            return w.portalOccupancy.unknown || !!w.portalOccupancy.tiles[engines.coordinates.key(p)];
        }
        var occ = {unknown:false, tiles:{}};
        ['guest', 'staff'].forEach(function(type){
            map.getAllEntities(type).forEach(function(e){
                if (!Number.isFinite(e.x) || !Number.isFinite(e.y)){
                    occ.unknown = true;
                    return;
                }
                occ.tiles[engines.coordinates.key({x:Math.floor(e.x / 32), y:Math.floor(e.y / 32)})] = true;
            });
        });
        if (w)w.portalOccupancy = occ;
        return occ.unknown || !!occ.tiles[engines.coordinates.key(p)];
    }

    function portalLandSafe(p){
        if (!state.terrainWork || state.profile === 0 || park.getFlag('forbidLandscapeChanges') || !engines.mapSurvey.inside(p.x, p.y))return false;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        // Native landsetheight changes only this tile and can remove scenery.
        // Never allow any existing element (including elevated track) on it.
        return !!(g && g.hasOwnership && !g.parkFences && !g.waterHeight && es.length === 1 && !portalOccupied(p));
    }

    function portalTerrainPlan(p, z, sd, es){
        var g = engines.mapSurvey.surface(es);
        if (!g || sd === null || pathSurfaceFits(g, z, sd) || !portalLandSafe(p) || !engines.topLevel.ceilingAllowed(z,48,true))return null;
        var slope = PORTAL_SLOPES[sd];
        if (slope === undefined || Math.abs(g.baseZ - z) > 32 || Math.abs(engines.clearance.terrainTop(g) - (z + 16)) > 32)return null;
        if (!pathSurfaceFits({baseZ:z, slope:slope}, z, sd))return null;
        return {p:{x:p.x, y:p.y}, oldZ:g.baseZ, oldSlope:g.slope, z:z, slope:slope};
    }

    function samePortal(a, b){
        return !!(a && b && engines.coordinates.same(a.p, b.p) && a.z === b.z && a.slope === b.slope && a.oldZ === b.oldZ && a.oldSlope === b.oldSlope);
    }

    function portalLandMatches(p, z, slope){
        var g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
        return !!(g && g.baseZ === z && g.slope === slope);
    }

    function portalLandArgs(p, z, slope){
        return {x:p.x * 32, y:p.y * 32, height:z / 8, style:slope};
    }

    // Native footpath clearance includes the four terrain corners.
    // A fully underground piece is legal; a piece intersecting the surface
    // must fit its low/high quarters. Match the native v0.5.8 rule.
    registerInitializer(396, function () {
        PORTAL_SLOPES = [12,9,3,6];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        pathSurfaceFits: pathSurfaceFits,
        portalLandArgs: portalLandArgs,
        portalLandMatches: portalLandMatches,
        portalLandSafe: portalLandSafe,
        portalTerrainPlan: portalTerrainPlan,
        samePortal: samePortal
    });
}
