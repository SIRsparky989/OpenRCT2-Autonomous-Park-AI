/*
 * Autonomous Park AI v0.22.0 – terrain/trackTerrain
 * Owns track terrain responsibilities.
 * Explicit dependencies: clearance, config, coordinates, mapSurvey, parkState, topLevel, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createTrackTerrainMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Site preparation: a virtual planning view first. Only the exact footprint and access tiles of a viable project are changed.
    function terrainSafe(p){
        if (engines.workScheduler.planningWork){
            var w = engines.workScheduler.planningWork;
            if (w.terrainTick !== w.started){
                w.terrainTick = w.started;
                w.terrainOccupied = {};
                w.terrainUnknown = false;
                ['guest', 'staff'].forEach(function(type){
                    map.getAllEntities(type).forEach(function(e){
                        if (typeof e.x !== 'number' || typeof e.y !== 'number'){
                            w.terrainUnknown = true;
                            return;
                        }
                        w.terrainOccupied[engines.coordinates.key({x:Math.floor(e.x / 32), y:Math.floor(e.y / 32)})] = true;
                    });
                });
            }
            return !w.terrainUnknown && !w.terrainOccupied[engines.coordinates.key(p)] && !engines.config.DIRS.some(function(_, d){
                return w.terrainOccupied[engines.coordinates.key(engines.coordinates.add(p, d))];
            });
        }
        return ['guest', 'staff'].every(function(type){
            return !map.getAllEntities(type).some(function(e){
                return typeof e.x !== 'number' || typeof e.y !== 'number' || engines.coordinates.dist(p, {x:Math.floor(e.x / 32), y:Math.floor(e.y / 32)}) <= 1;
            });
        });
    }

    // Native tunnel-transition recovery. Only a native land-specific rejection may trigger it.
    function mixedGroundError(r){
        var message = r ? [r.errorTitle, r.errorMessage].filter(Boolean).join(' '):'';
        return /(?:partly|partially)\s+(?:above[\s\S]*below|below[\s\S]*above)|(?:gedeeltelijk|deels)[\s\S]*(?:boven[\s\S]*onder|onder[\s\S]*boven)[\s\S]*grond/i.test(message);
    }

    function trackLandError(r){
        var message = r ? [r.errorTitle, r.errorMessage].filter(Boolean).join(' '):'';
        return mixedGroundError(r) || /raise\s+or\s+lower\s+(?:the\s+)?(?:land|ground)|lower\s+or\s+raise\s+(?:the\s+)?(?:land|ground)|verhoog\w*\s+of\s+verlaag|verlaag\w*\s+of\s+verhoog|(?:grond|terrein).*verhoog.*verlaag|(?:grond|terrein).*verlaag.*verhoog|(?:verhoog|verlaag).*(?:grond|terrein).*eerst/i.test(message);
    }

    function trackSupportError(r){
        var message = r ? [r.errorTitle, r.errorMessage].filter(Boolean).join(' '):'';
        return /too high for (?:the )?supports|supports (?:are )?too high|support(?:s| height)? (?:is )?too high|te hoog voor (?:de )?(?:ondersteuningen|steunen)|ondersteuningen zijn te hoog/i.test(message);
    }

    function trackStructuralError(r){
        return trackLandError(r) || trackSupportError(r);
    }

    function trackLandStructureSafe(p, id){
        if (!state.terrainWork || state.profile === 0 || park.getFlag('forbidLandscapeChanges') || !engines.mapSurvey.inside(p.x, p.y))return false;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        if (!g || !g.hasOwnership || g.parkFences || g.waterHeight || es.length !== 1)return false;
        // Adjacent existing infrastructure must not be changed by levelling. Own unfinished track is allowed adjacent only.
        for (var d = 0; d < 4; d++){
            var q = engines.coordinates.add(p, d);
            if (engines.mapSurvey.elements(q.x, q.y).some(function(e){
                return e.type === 'footpath' || e.type === 'entrance' || e.type === 'wall' || e.type === 'large_scenery' || (e.type === 'track' && e.ride !== id);
            }))return false;
        }
        return true;
    }

    function trackLandSafe(p, id){
        return trackLandStructureSafe(p, id) && terrainSafe(p);
    }

    // Native clearance is not fully exposed through the scripting descriptor.
    // Check near-surface dry volumes before any track is actually placed, not
    // only those the approximate planner calls portals. Wet tracks are untouched.
    function terrainProbeNeeded(parts){
        return parts.some(function(f){
            var g = engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x, f.p.y));
            return g && !g.waterHeight && (f.z <= engines.clearance.terrainTop(g) + 32 || g.slope !== 0 && f.z <= engines.clearance.terrainTop(g) + 48);
        });
    }

    function trackLandCandidates(parts, stationZ, id, used, lockedMode, mixedNative, supportNative){
        var grouped = {}, below = 0, above = 0;
        parts.forEach(function(f){
            var k = engines.coordinates.key(f.p), g = engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x, f.p.y));
            if (!g)return;
            var a = grouped[k] || (grouped[k] = {p:f.p, g:g, low:f.z, high:f.z});
            a.low = Math.min(a.low, f.z);
            a.high = Math.max(a.high, f.z);
            if (f.z < engines.clearance.terrainTop(g))below++; else above++;
        });
        if(supportNative){
            var raises=[];
            Object.keys(grouped).forEach(function(k){
                var a=grouped[k],g=a.g;
                if(!trackLandSafe(a.p,id))return;
                engines.topLevel.supportRaiseLevels(g,a.low,a.high).forEach(function(h){
                    var tag=k+':'+h;
                    if(!used[tag])raises.push({p:a.p,z:h,oldZ:g.baseZ,oldSlope:g.slope,tag:tag,mode:'support',score:h-g.baseZ});
                });
            });
            return raises.sort(function(a,b){return a.score-b.score;});
        }
        var out = [], modeCost = {surface:0, tunnel:0}, impossible = {surface:0, tunnel:0};
        Object.keys(grouped).forEach(function(k){
            var a = grouped[k], g = a.g, lo = Math.floor(a.low / 16) * 16, hi = Math.ceil((a.high + 64) / 16) * 16;
            [['surface', lo, engines.clearance.terrainTop(g) <= a.low], ['tunnel', hi, g.baseZ >= a.high + 64]].forEach(function(m){
                if (m[2])return;
                modeCost[m[0]] += Math.abs(m[1] - g.baseZ) + 16;
                if (!engines.topLevel.terrainHeightAllowed(m[1]) || !trackLandSafe(a.p, id))impossible[m[0]]++;
            });
        });
        Object.keys(grouped).forEach(function(k){
            var a = grouped[k], g = a.g;
            if (!trackLandSafe(a.p, id))return;
            // Flat ground either wholly below the piece or high enough to cover its conservative clearance envelope.
            var lo = Math.floor(a.low / 16) * 16, hi = Math.ceil((a.high + 64) / 16) * 16;
            // Prefer a tunnel when the segment is mostly below ground. For a mixed segment, prefer the nearby level.
            var prefer = below > above ? 'tunnel':above > below ? 'surface':(stationZ < g.baseZ ? 'tunnel':'surface');
            // Never reshape already-clear tiles solely because an unrelated native action failed.
            var mixed = below > 0 && above > 0, intersects = a.low < engines.clearance.terrainTop(g) && a.high + 64 > g.baseZ;
            var attempted = Object.keys(used).some(function(tag){
                return tag.indexOf(k + ':') === 0;
            });
            var nearBoundary = Math.abs(a.low - g.baseZ) <= 16 || Math.abs(a.high + 64 - g.baseZ) <= 16;
            if (!mixed && !intersects && g.slope === 0 && !attempted && !nearBoundary && Object.keys(grouped).length === 1 && !mixedNative)return;
            var levels = [{z:lo, mode:'surface', extra:0}, {z:hi, mode:'tunnel', extra:0}];
            if (attempted || nearBoundary || g.slope !== 0 || mixedNative)[16, 32, 48, 64].forEach(function(n){
                levels.push({z:lo - n, mode:'surface', extra:n}, {z:hi + n, mode:'tunnel', extra:n});
            });
            levels.forEach(function(c){
                var delta = Math.abs(c.z - g.baseZ), tag = k + ':' + c.z;
                if (used[tag] || !engines.topLevel.terrainHeightAllowed(c.z) || delta > 256 || (!delta && g.slope === 0))return;
                if (c.mode === 'surface' && g.baseZ <= lo && g.slope === 0 && (!mixedNative || !c.extra || c.z >= g.baseZ))return;
                if (c.mode === 'tunnel' && g.baseZ >= hi && g.slope === 0 && (!mixedNative || !c.extra || c.z <= g.baseZ))return;
                out.push({p:a.p, z:c.z, oldZ:g.baseZ, oldSlope:g.slope, tag:tag, mode:c.mode, score:delta + (c.mode === prefer ? 0:8) + c.extra * 3});
            });
        });
        var multiple = Object.keys(grouped).length > 1;
        if (multiple){
            out = out.filter(function(c){
                return !impossible[c.mode];
            });
            out.forEach(function(c){
                c.score += modeCost[c.mode] * 0.55;
            });
            if (lockedMode){
                var sameMode = out.filter(function(c){
                    return c.mode === lockedMode;
                });
                if (sameMode.length && !impossible[lockedMode])out = sameMode;
            }
        }
        return out.sort(function(a, b){
            return a.score - b.score;
        });
    }

    // Estimate mixed surface/underground pieces before committing a whole ride.
    function trackTerrainRisk(design, origin, dir, z){
        var w = engines.workScheduler.workCell("risk:" + design.signature + ":" + engines.coordinates.key(origin) + ":" + dir + ":" + z);
        if (w.mixed === undefined){
            w.mixed = 0;
            w.intersects = 0;
            w.protected = 0;
        }
        for (var i = w.i || 0; i < design.steps.length; i++){
            w.i = i;
            engines.workScheduler.workCheck();
            var t = design.steps[i];
            var above = false, below = false, hit = false;
            t.parts.forEach(function(f){
                var p = engines.coordinates.translated(origin, engines.coordinates.rotate(f, dir)), g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y)), h = z + f.z;
                if (!g)return;
                if (h >= engines.clearance.terrainTop(g))above = true; else below = true;
                if (h < engines.clearance.terrainTop(g) && h + 48 > g.baseZ){
                    hit = true;
                    if (!trackLandStructureSafe(p, - 1))w.protected++;
                }
            });
            if (above && below)w.mixed++; else if (hit)w.intersects++;
            w.i = i + 1;
        }
        return w.mixed * 16 + Math.min(90, w.intersects * 4) + Math.min(240, w.protected * 20);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        mixedGroundError: mixedGroundError,
        terrainSafe: terrainSafe,
        trackLandCandidates: trackLandCandidates,
        trackLandError: trackLandError,
        trackLandSafe: trackLandSafe,
        trackLandStructureSafe: trackLandStructureSafe,
        trackStructuralError: trackStructuralError,
        trackSupportError: trackSupportError,
        trackTerrainRisk: trackTerrainRisk
    });
}
