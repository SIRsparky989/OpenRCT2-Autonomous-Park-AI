/*
 * Autonomous Park AI v0.22.0 – learning/spatialFailures
 * Owns spatial failures responsibilities.
 * Explicit dependencies: coordinates, mapSurvey, parkState, verification
 * Private variables and functions remain in this motor closure.
 */
function createSpatialFailuresMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function terrainRejectKey(kind, site, z, t){
        var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(t, site.dir));
        return kind.type + ":" + t.type + ":" + ((t.dir + site.dir) % 4) + ":" + engines.coordinates.key(p) + ":" + (z + t.z);
    }

    function terrainRejectFingerprint(site, z, t, ownRide){
        var seen = {};
        engines.verification.stepParts(site, t).forEach(function(f){
            seen[engines.coordinates.key(f.p)] = f.p;
            for (var d = 0; d < 4; d++){
                var q = engines.coordinates.add(f.p, d);
                seen[engines.coordinates.key(q)] = q;
            }
        });
        return Object.keys(seen).map(function(k){
            return seen[k];
        }).sort(function(a, b){
            return a.x - b.x || a.y - b.y;
        }).map(function(p){
            var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
            return engines.coordinates.key(p) + ":" + (g ? [g.baseZ, g.slope, g.waterHeight || 0, + !!g.hasOwnership, + !!g.hasConstructionRights, g.parkFences || 0].join('/'):'none') + ":" + es.filter(function(e){
                return e.type !== 'surface' && !(ownRide != null && e.type === 'track' && e.ride === ownRide);
            }).map(function(e){
                return [e.type, e.baseZ, e.clearanceZ, e.trackType, e.object].join('/');
            }).sort().join(',');
        }).join(';');
    }

    function rememberedTerrainReject(kind, site, z, t){
        if (!kind || !t)return false;
        var key = terrainRejectKey(kind, site, z, t), r = state.terrainRejects[key];
        return !!(r && r.until > date.monthsElapsed && r.fingerprint === terrainRejectFingerprint(site, z, t));
    }

    function rememberTerrainReject(kind, site, z, t, fingerprint){
        if (!kind || !t)return;
        var k = terrainRejectKey(kind, site, z, t);
        state.terrainRejects[k] = {fingerprint:fingerprint || terrainRejectFingerprint(site, z, t), until:date.monthsElapsed + 2};
        var keys = Object.keys(state.terrainRejects);
        if (keys.length > 256)delete state.terrainRejects[keys[0]];
    }

    function supportProfileId(site, z, t, i){
        return i + ':' + site.dir + ':' + (z + t.z);
    }

    function supportProfile(site, z, t){
        return engines.verification.stepParts(site, t).map(function(f){
            var g = engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x, f.p.y));
            return g ? [z + f.z, g.baseZ, g.slope, g.waterHeight || 0, + !!g.hasOwnership, + !!g.hasConstructionRights].join('/'):'none';
        }).join(';');
    }

    function supportGroupKey(kind, design){
        return kind.type + ':' + design.signature;
    }

    function knownSupportProfile(kind, design, site, z, t, i){
        if (!kind || !design)return false;
        var group = state.supportRejects[supportGroupKey(kind, design)];
        if (!group)return false;
        var r = group[supportProfileId(site, z, t, i)];
        return !!(r && r.until > date.monthsElapsed && r.profile === supportProfile(site, z, t));
    }

    function rememberSupportProfile(kind, design, site, z, t, i){
        if (!kind || !design)return;
        var k = supportGroupKey(kind, design), group = state.supportRejects[k] || (state.supportRejects[k] = {});
        group[supportProfileId(site, z, t, i)] = {profile:supportProfile(site, z, t), until:date.monthsElapsed + 2};
        var ids = Object.keys(group);
        if (ids.length > 12)delete group[ids[0]];
        var keys = Object.keys(state.supportRejects);
        if (keys.length > 128)delete state.supportRejects[keys[0]];
    }

    function flatSupportKey(kind,site,z){
        return 'flat-support:'+kind.type+':'+engines.coordinates.key(site.origin)+':'+site.dir+':'+z;
    }
    function flatSupportFingerprint(site){
        return (site.footprint||[]).map(function(p){
            var g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(p.x,p.y));
            return engines.coordinates.key(p)+':'+(g?[g.baseZ,g.slope,g.waterHeight||0].join('/'):'none');
        }).sort().join(';');
    }
    function rememberedFlatSupport(kind,site,z){
        if(!kind||!site||!site.origin)return false;
        var r=state.terrainRejects[flatSupportKey(kind,site,z)];
        return !!(r&&r.until>date.monthsElapsed&&r.fingerprint===flatSupportFingerprint(site));
    }
    function rememberFlatSupport(kind,site,z){
        if(!kind||!site||!site.origin)return;
        state.terrainRejects[flatSupportKey(kind,site,z)]={fingerprint:flatSupportFingerprint(site),until:date.monthsElapsed+2};
        var keys=Object.keys(state.terrainRejects);if(keys.length>256)delete state.terrainRejects[keys[0]];
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        rememberedFlatSupport:rememberedFlatSupport,
        rememberFlatSupport:rememberFlatSupport,
        knownSupportProfile: knownSupportProfile,
        rememberedTerrainReject: rememberedTerrainReject,
        rememberSupportProfile: rememberSupportProfile,
        rememberTerrainReject: rememberTerrainReject,
        terrainRejectFingerprint: terrainRejectFingerprint
    });
}
