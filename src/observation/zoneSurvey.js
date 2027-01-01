/*
 * Autonomous Park AI v0.22.0 – observation/zoneSurvey
 * Owns zone survey responsibilities.
 * Explicit dependencies: buildVolume, clearance, coordinates, mapSurvey, parkState, verticalSpace
 * Private variables and functions remain in this motor closure.
 */
function createZoneSurveyMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var globalZones;

    // Scan distinct vertical zones incrementally; never depend on viewport coordinates.
    function surveyZone(pt){
        var g = engines.mapSurvey.surface(engines.mapSurvey.elements(pt.x, pt.y));
        if (!g || !g.hasOwnership)return;
        var base=engines.clearance.terrainTop(g),deck=Math.max(base,g.waterHeight||0), levels=engines.verticalSpace.candidateLevels(g,engines.mapSurvey.elements(pt.x,pt.y),deck,17,true);
        if(levels.length>6){var extra=levels.slice(4),off=(state.cycles+pt.x+pt.y)%extra.length;levels=levels.slice(0,4).concat(extra.slice(off).concat(extra.slice(0,off)).slice(0,2));}
        levels.forEach(function(z){
            var k = engines.coordinates.key(pt) + ':' + z;
            if (!engines.buildVolume.stationSpace(pt, z)){
                delete globalZones[k];
                return;
            }
            var room = 0;
            for (var dx = - 4; dx <= 4; dx += 2)for (var dy = - 4; dy <= 4; dy += 2)if (engines.buildVolume.stationSpace({x:pt.x + dx, y:pt.y + dy}, z))room++;
            if (room >= 10)globalZones[k] = {p:pt, z:z, room:room * 3, height:engines.buildVolume.heightClass(pt, z)}; else delete globalZones[k];
        });
    }

    function zoneTargets(limit){
        var keys = Object.keys(globalZones);
        if (limit && keys.length > limit){
            var start = (state.cycles * limit) % keys.length;
            keys = keys.slice(start).concat(keys.slice(0, start)).slice(0, limit);
        }
        return keys.map(function(k){
            return globalZones[k];
        }).filter(function(a){
            return engines.buildVolume.stationSpace(a.p, a.z);
        });
    }

    registerInitializer(99, function () {
        globalZones = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get globalZones() { return globalZones; },
        set globalZones(value) { globalZones = value; },
        surveyZone: surveyZone,
        zoneTargets: zoneTargets
    });
}
