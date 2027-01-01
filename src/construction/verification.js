/*
 * Autonomous Park AI v0.22.0 – construction/verification
 * Owns verification responsibilities.
 * Explicit dependencies: assetOwnership, buildVolume, clearance, coordinates, layoutOriginality, mapSurvey, pathGeometry, rideAccess, trackLibrary, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createVerificationMotor(engines, registerInitializer) {
    "use strict";

    function sameTrackType(actual, planned){
        return actual === planned || (engines.trackLibrary.stationPiece(planned) && engines.trackLibrary.stationPiece(actual));
    }

    function stepParts(site, t){
        return t.parts.map(function(f){
            var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir));
            return {p:p, z:f.z};
        });
    }

    function stepMatches(site, z, id, t){
        return stepParts(site, t).every(function(f){
            return engines.mapSurvey.elements(f.p.x, f.p.y).some(function(e){
                return e.type === 'track' && e.baseZ === z + f.z && e.ride === id && sameTrackType(e.trackType, t.type) && (!t.lift || typeof e.hasChainLift !== 'boolean' || e.hasChainLift) && (!site.design.nativeImport || ((typeof e.isInverted !== 'boolean' || e.isInverted === !!(t.flags & 2)) && (typeof e.hasChainLift !== 'boolean' || e.hasChainLift === !!t.lift) && (typeof e.colourScheme !== 'number' || e.colourScheme === t.colour) && ([99, 100].indexOf(t.type) < 0 || typeof e.brakeBoosterSpeed !== 'number' || e.brakeBoosterSpeed === t.brakeSpeed))) && e.direction === (t.dir + site.dir) % 4 && !e.isGhost;
            });
        });
    }

    function verifyBuiltParts(site, z, id){
        var w = engines.workScheduler.workCell('built:' + id + ':' + site.design.signature);
        for (var i = w.i || 0; i < site.design.steps.length; i++){
            w.i = i;
            engines.workScheduler.workCheck();
            if (!stepMatches(site, z, id, site.design.steps[i]))return false;
            w.i = i + 1;
        }
        return true;
    }

    function verifyCircuit(site, z, id){
        if (site.design.openTrack || site.design.library){
            var r = engines.assetOwnership.findRide(id);
            if (!r || r.mode !== site.design.operatingMode)return false;
        }
        var ordered = engines.layoutOriginality.orderedTrack(site.design);
        var start = ordered[0], startPos = engines.coordinates.translated(site.origin, engines.coordinates.rotate(start.parts[0], site.dir)), firstZ = z + start.parts[0].z, es = engines.mapSurvey.elements(startPos.x, startPos.y), idx = - 1;
        for (var i = 0; i < es.length; i++)if (es[i].type === 'track' && es[i].ride === id && es[i].baseZ === firstZ && sameTrackType(es[i].trackType, start.type) && es[i].direction === (start.dir + site.dir) % 4){
            idx = i;
            break;
        }
        if (idx < 0)return false;
        var it = map.getTrackIterator({x:startPos.x * 32, y:startPos.y * 32}, idx);
        if (!it || !it.position)return false;
        var first = it.position, visited = {};
        for (var j = 0; j < site.design.steps.length; j++){
            var p = it.position, k = p.x + ',' + p.y + ',' + p.z + ',' + p.direction;
            var planned = ordered[j], where = engines.coordinates.translated(site.origin, engines.coordinates.rotate(planned, site.dir));
            if (visited[k] || p.x !== where.x * 32 || p.y !== where.y * 32 || p.z !== z + planned.z || (p.direction & 3) !== (planned.dir + site.dir) % 4 || (it.segment && typeof it.segment.type === 'number' && !sameTrackType(it.segment.type, planned.type)))return false;
            visited[k] = true;
            if (!it.next())return !!site.design.openTrack && j === site.design.steps.length - 1;
            var n = it.position;
            if (!n)return false;
            if (j === site.design.steps.length - 1)return !site.design.openTrack && n.x === first.x && n.y === first.y && n.z === first.z && n.direction === first.direction;
        }
        return false;
    }

    function nativeStationConflict(site, z, id){
        if (!site.design || !site.design.nativeImport)return null;
        var pairs = site.portals || [{station:0, en:site.en, ex:site.ex, entranceDir:site.entranceDir, exitDir:site.exitDir}], ids = {};
        function lookup(p, d){
            var at = engines.coordinates.add(p, d);
            return engines.mapSurvey.elements(at.x, at.y).filter(function(e){
                return e.type === 'track' && e.ride === id && e.baseZ === z && engines.trackLibrary.stationPiece(e.trackType) && typeof e.station === 'number' && !e.isGhost;
            })[0];
        }
        for (var i = 0; i < pairs.length; i++){
            var p = pairs[i], en = lookup(p.en, p.entranceDir), ex = lookup(p.ex, p.exitDir);
            if (en && ex && en.station !== ex.station)return 'station ' + i + ' entrance and exit resolve to different native stations ' + en.station + '/' + ex.station;
            if (en || ex){
                var n = (en || ex).station;
                if (ids[n] !== undefined)return 'planned stations ' + ids[n] + ' and ' + i + ' resolve to the same native station ' + n;
                ids[n] = i;
            }
        }
        return null;
    }

    function ownTrack(p, z, id){
        return engines.mapSurvey.elements(p.x, p.y).some(function(e){
            return e.type === 'track' && e.baseZ === z && e.ride === id && !e.isGhost;
        });
    }

    function ownEntrance(p, z, id){
        return engines.mapSurvey.elements(p.x, p.y).some(function(e){
            return e.type === 'entrance' && e.baseZ === z && e.ride === id && !e.isGhost;
        });
    }

    function access(p, d, z){
        var e = engines.pathGeometry.pathElement(p, z);
        return !!(e && (e.edges & (1 << d)));
    }

    function portalConflict(site,z){
        var pairs=site.portals||(site.en?[site]:[]);
        for(var i=0;i<pairs.length;i++){
            var issue=engines.buildVolume.portalIssue(pairs[i].en,z,false)||engines.buildVolume.portalIssue(pairs[i].ex,z,true);
            if(issue)return 'Station '+(pairs[i].station==null?i:pairs[i].station)+' | '+issue;
        }
        return null;
    }

    // Transaction: stage-by-stage validation. No demolition of player assets. Stop and report partial builds.
    function accessConflict(site, z){
        var reserved = {}, paths = site.paths || [], portals = site.portals || (site.en ? [{en:site.en, ex:site.ex}]:[]);
        for (var i = 0; i < paths.length; i++){
            var p = paths[i].p, k = engines.coordinates.key(p);
            if (reserved[k])return 'duplicate path ' + k;
            reserved[k] = true;
            if (!engines.pathGeometry.pathSpace(p, z, !!paths[i].queue))return 'path tile ' + k + ' Z ' + z + ' occupied or terrain incompatible';
        }
        for (var i = 0; i < portals.length; i++){
            var pp = portals[i];
            for (var j = 0; j < 2; j++){
                var p = j ? pp.ex:pp.en, k = engines.coordinates.key(p);
                if (reserved[k])return 'access tile ' + k + ' overlaps planned path/entrance';
                reserved[k] = true;
                var issue=engines.buildVolume.portalIssue(p,z,!!j);
                if(issue)return issue;
            }
        }
        var planned = {};
        for (var i = 0; i < paths.length; i++){
            var t = paths[i], p = t.p, prev = t.prev, prior = planned[engines.coordinates.key(prev)];
            if (!engines.pathGeometry.normal(prev, z) && !(prior && (!prior.queue || t.queue)) && !(t.queue && engines.pathGeometry.pathElement(prev, z) && engines.pathGeometry.pathElement(prev, z).isQueue))return 'previous normal/queue path unavailable ' + engines.coordinates.key(prev);
            for (var d = 0; d < 4; d++){
                var q = engines.coordinates.add(p, d);
                if (!engines.coordinates.same(q, prev) && (planned[engines.coordinates.key(q)] || engines.pathGeometry.hasAnyPath(q, z)))return 'unplanned adjacent path ' + engines.coordinates.key(q) + ' next to ' + engines.coordinates.key(p);
                if (engines.mapSurvey.elements(q.x, q.y).some(function(e){
                    return e.type === 'entrance' && Math.abs(e.baseZ - z) < 16;
                }))return 'existing entrance beside path ' + engines.coordinates.key(p);
            }
            planned[engines.coordinates.key(p)] = {queue:!!t.queue};
        }
        return null;
    }

    function reusedExitsValid(site, z, fresh){
        var pairs = site.portals || (site.en ? [site]:[]), paths = site.paths || [], old = engines.rideAccess.connectionCache;
        if (fresh)engines.rideAccess.connectionCache = {};
        try{
            return pairs.every(function(pair){
                if (!pair.exit)return false;
                if (paths.some(function(t){
                    return !t.queue && engines.coordinates.same(t.p, pair.exit);
                }))return true;
                return !!(engines.pathGeometry.normal(pair.exit, z) && engines.rideAccess.connected(site.anchor, pair.exit, z));
            });
        }finally{
            if (fresh)engines.rideAccess.connectionCache = old;
        }
    }

    function reservedAccess(site, p){
        return (site.paths || []).some(function(t){
            return engines.coordinates.same(t.p, p);
        }) || (site.portals || (site.en ? [{en:site.en, ex:site.ex}]:[])).some(function(t){
            return engines.coordinates.same(t.en, p) || engines.coordinates.same(t.ex, p);
        });
    }

    function tileReason(p, z, id){
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        if (!g)return 'no surface / map boundary';
        if (!g.hasOwnership && !engines.buildVolume.rightsTrackVolume(g, z,48))return 'unowned land or insufficient construction rights';
        if (g.waterHeight)return 'water Z ' + g.waterHeight + ' | requested Z ' + z + ' | ground top Z ' + engines.clearance.terrainTop(g) + ' | ' + (g.hasOwnership ? 'owned':'construction rights') + ' | ' + (z < g.waterHeight ? 'submerged':z === g.waterHeight ? 'water surface':'above water') + ' | ' + es.filter(function(e){
            return e.type !== 'surface';
        }).map(function(e){
            return e.type + ' ' + e.baseZ + '..' + e.clearanceZ;
        }).join(', ');
        return 'ground Z ' + g.baseZ + ' slope ' + g.slope + ' | ' + es.filter(function(e){
            return e.type !== 'surface';
        }).map(function(e){
            return e.type + ' ' + e.baseZ + '..' + e.clearanceZ + (e.ride === id ? ' (own ride)':'');
        }).join(', ');
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        access: access,
        accessConflict: accessConflict,
        portalConflict: portalConflict,
        nativeStationConflict: nativeStationConflict,
        ownEntrance: ownEntrance,
        ownTrack: ownTrack,
        reservedAccess: reservedAccess,
        reusedExitsValid: reusedExitsValid,
        stepMatches: stepMatches,
        stepParts: stepParts,
        tileReason: tileReason,
        verifyBuiltParts: verifyBuiltParts,
        verifyCircuit: verifyCircuit
    });
}
