/*
 * Autonomous Park AI v0.22.0 – construction/trackLibrary
 * Owns track library responsibilities.
 * Explicit dependencies: coasterStrategy, coordinates, importFailures, inventory, launchDesign, layoutOriginality, libraryJobs, localTracks, nativeCapabilities, parkState, physics, trackGeometry, trackMacros, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createTrackLibraryMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var localGeometryCache, indexStats={};

    function availableLibraryDesigns(kind){
        return engines.workScheduler.workOnce('library-ready:' + kind.type, function(){
            return libraryDesigns(kind).filter(function(d){
                return !engines.importFailures.importTrackBlocked(kind, d);
            });
        });
    }

    function trackKnowledge(type){
        return engines.localTracks.localTracks && engines.localTracks.localTracks.knowledge && engines.localTracks.localTracks.knowledge[type] || null;
    }

    function stationPiece(t){
        return t === 1 || t === 2 || t === 3;
    }

    function importVehicle(r, kind){
        if (!r.vehicleKey)return null;
        var key = String(r.vehicleKey).trim().toLowerCase();
        var found = engines.inventory.rideObjectsIndex().keys[key] || [];
        if (!found.length)return null;
        var inv = engines.inventory.constructionInventory();
        return found.filter(function(o){
            return (!o.rideType || o.rideType.indexOf(kind.type) >= 0) && inv.some(function(i){
                return i.type === 'ride' && i.rideType === kind.type && i.object === o.index;
            });
        })[0] || null;
    }

    function importKind(r, kind){
        if (r.format !== 2 || !r.vehicleKey)return r.type === kind.type;
        var key=String(r.vehicleKey).trim().toLowerCase(),matching=engines.inventory.rideObjectsIndex().keys[key]||[];
        // The exact declared track type is authoritative even when the source
        // train is unresearched. OpenRCT2 exposes these designs with a vehicle
        // warning; the planner must choose a researched object of the SAME type.
        // Alternative type mappings require loaded source-object support.
        if(r.type===kind.type)return true;
        return Array.isArray(r.types)&&r.types.indexOf(kind.type)>=0&&matching.some(function(o){
            return Array.isArray(o.rideType)&&o.rideType.indexOf(kind.type)>=0;
        });
    }

    function indexReport(kind){
        var key=engines.libraryJobs.libraryCacheKey(kind),v=indexStats[key];
        if(!v)return 'library not indexed';
        return 'library '+v.accepted+'/'+v.total+' originals | '+v.examined+' decoded | '+(v.examined-v.accepted)+' geometry rejected | '+v.substituted+' alternate vehicles'+(v.examined<v.total?' | indexing':' | complete');
    }
    function recordReplay(key,r,d){
        var v=indexStats[key];if(!v)return;
        v.examined++;
        if(d){v.accepted++;if(d.libraryVehicleFallback)v.substituted++;}
    }

    function decodeLibraryPiece(r, a, kind){
        if (r.format !== 2)return {type:a[0], lift:!!a[1], brakeSpeed:a[2] || 0, colour:0, seatRotation:4, flags:a[1] ? 1:0};
        var t = a[0], f = a[1];
        if (r.source === 'RCT2' && t === 101)t = 255;
        if (r.source === 'RCT2' && t === 100 && (kind.type === 54 || kind.type === 94))t = 256;
        return {type:t, lift:!!(f & 128), brakeSpeed:t === 99 || t === 100 ? (f & 15) * 2:2, colour:(f >> 4) & 3, seatRotation:stationPiece(t) || t === 99 || t === 100 ? 4:f & 15, flags:(f & 128 ? 1:0) | (f & 64 ? 2:0), stationIndex:stationPiece(t) ? f & 3:null};
    }

    // Native descriptor traversal; preserve source station pieces, settings and exact geometry.
    // The source mode is quoted by the game. A non-circuit is permitted only for an open-capable mode.
    function normalizeNativeStations(groups, steps, start, closed){
        if (!groups.length || !steps[start] || !stationPiece(steps[start].type))return null;
        var selected = steps[start];
        // End and begin markers, or differing source station indices, identify distinct stations.
        var tail = steps[steps.length - 1], head = steps[0];
        if (closed && groups.length > 1 && groups[0].first === 0 && groups[groups.length - 1].first + groups[groups.length - 1].steps.length === steps.length && tail.type !== 1 && head.type !== 2 && tail.sourceStation === head.sourceStation){
            var leading = groups.shift(), trailing = groups.pop();
            trailing.steps = trailing.steps.concat(leading.steps);
            groups.unshift(trailing);
        }
        var chosen = - 1;
        for (var i = 0; i < groups.length; i++)if (groups[i].steps.indexOf(selected) >= 0){
            chosen = i;
            break;
        }
        if (chosen < 0)return null;
        groups = groups.slice(chosen).concat(groups.slice(0, chosen));
        groups.forEach(function(g, i){
            g.index = i;
            g.steps.forEach(function(t){
                t.stationIndex = i;
            });
        });
        return {groups:groups, start:groups[0].first, length:groups[0].steps.length};
    }

    function replayLocal(kind, r){
        if (!r || !importKind(r, kind) || [0, 1, 2, 3, 4, 5, 8, 12, 23, 34, 35, 36].indexOf(r.mode) < 0 || r.mode === 12 && kind.type !== 22 || !Array.isArray(r.seq) || r.seq.length < 2 || r.seq.length > 2400 || r.station < 1 || r.station > 240)return null;
        var v2 = r.format === 2, stationStart = r.stationStart || 0;
        var pos = {x:0, y:0}, d = 0, h = 0, steps = [], foot = [], origins = {}, byTile = {}, bank = 0, slope = 0, minH = 0, maxH = 0, groups = [], group = null, wasStation = false;
        for (var i = 0; i < r.seq.length; i++){
            var a = r.seq[i];
            if (!Array.isArray(a) || !isFinite(a[0]) || Math.floor(a[0]) !== a[0] || a[0] < 0 || a[0] > 350 || v2 && (!Number.isInteger(a[1]) || a[1] < 0 || a[1] > 255))return null;
            var data = decodeLibraryPiece(r, a, kind), t = data.type, seg = engines.trackGeometry.descriptor(t);
            if (!seg || !isFinite(seg.beginDirection) || !isFinite(seg.endDirection) || seg.beginDirection < 0 || seg.beginDirection > 7 || seg.endDirection < 0 || seg.endDirection > 7 || !seg.elements || !seg.elements.length || !isFinite(seg.beginZ) || !isFinite(seg.endZ) || !isFinite(seg.endX) || !isFinite(seg.endY) || seg.endX % 32 || seg.endY % 32)return null;
            var isStation = stationPiece(t);
            if (!v2 && (t === 1) !== (i >= stationStart && i < stationStart + r.station))return null;
            if (i === 0){
                bank = seg.beginBank || 0;
                slope = seg.beginSlope || 0;
                d = seg.beginDirection & 4;
            }
            if ((d & 4) !== (seg.beginDirection & 4))return null;
            var rotation = d & 3;
            if (!v2 && (typeof seg.beginBank === 'number' && seg.beginBank !== bank || typeof seg.beginSlope === 'number' && seg.beginSlope !== slope))return null;
            if (!v2 && data.lift && seg.allowsChainLift === false && !(r.mode === 2 && i < stationStart))return null;
            var base = h - seg.beginZ, parts = [], anchor = pos.x + ',' + pos.y + ':' + base + ':' + d;
            if (origins[anchor])return null;
            origins[anchor] = true;
            if (isStation && !wasStation){
                group = {index:groups.length, sourceIndex:data.stationIndex, first:i, steps:[]};
                groups.push(group);
            }
            for (var j = 0; j < seg.elements.length; j++){
                var e = seg.elements[j];
                if (!isFinite(e.x) || !isFinite(e.y) || !isFinite(e.z) || e.x % 32 || e.y % 32)return null;
                var f = engines.coordinates.translated(pos, engines.coordinates.rotate({x:e.x / 32, y:e.y / 32}, rotation)), zz = base + e.z, k = engines.coordinates.key(f);
                if (Math.abs(f.x) > 256 || Math.abs(f.y) > 256 || zz < - 2032 || zz > 2032)return null;
                parts.push({x:f.x, y:f.y, z:zz});
                minH = Math.min(minH, zz);
                maxH = Math.max(maxH, zz);
            }
            var st = {x:pos.x, y:pos.y, z:base, dir:rotation, diagonal:!!(d & 4), type:t, parts:parts, lift:data.lift, brakeSpeed:data.brakeSpeed, colour:data.colour, seatRotation:data.seatRotation, flags:data.flags, stationIndex:isStation ? group.index:null, sourceStation:data.stationIndex};
            steps.push(st);
            if (isStation)group.steps.push(st);
            wasStation = isStation;
            var off = engines.coordinates.rotate({x:seg.endX / 32, y:seg.endY / 32}, rotation);
            d = ((rotation + (seg.endDirection & 3) - (seg.beginDirection & 3) + 4) % 4) | (seg.endDirection & 4);
            pos = engines.coordinates.translated(pos, off);
            if (!(d & 4))pos = engines.coordinates.add(pos, d);
            h = base + seg.endZ;
            bank = typeof seg.endBank === 'number' ? seg.endBank:0;
            slope = typeof seg.endSlope === 'number' ? seg.endSlope:0;
        }
        var closed = !(pos.x || pos.y || d || h), open = !closed;
        if (!v2){
            open = [1, 34, 12].indexOf(r.mode) < 0;
            if (!open && (!closed || bank || slope))return null;
            if (open && engines.launchDesign.launchModes(kind).indexOf(r.mode) < 0)return null;
        }
        else if (open && [1, 12, 34, 36].indexOf(r.mode) >= 0)return null;
        var stationLength = r.station;
        if (v2){
            var fixed = normalizeNativeStations(groups, steps, stationStart, closed);
            if (!fixed)return null;
            groups = fixed.groups;
            stationStart = fixed.start;
            stationLength = fixed.length;
        }
        if (!groups.length || groups.length > 4 || stationLength > 240 || !steps[stationStart] || !stationPiece(steps[stationStart].type))return null;
        // Put the first station at the planner's zero-height reference. Keep original track order
        // separately for open tracks; closed plans may rotate without changing their geometry.
        var first = steps[stationStart], rot = (4 - first.dir) % 4, origin = {x:first.x, y:first.y, z:first.z};
        steps.forEach(function(t){
            var q = engines.coordinates.rotate({x:t.x - origin.x, y:t.y - origin.y}, rot);
            t.x = q.x;
            t.y = q.y;
            t.z -= origin.z;
            t.dir = (t.dir + rot) % 4;
            t.parts.forEach(function(f){
                var w = engines.coordinates.rotate({x:f.x - origin.x, y:f.y - origin.y}, rot);
                f.x = w.x;
                f.y = w.y;
                f.z -= origin.z;
                var k = engines.coordinates.key(f), old = byTile[k];
                if (!old){
                    old = {x:f.x, y:f.y, z:f.z, ds:[]};
                    byTile[k] = old;
                    foot.push(old);
                }else old.z = Math.min(old.z, f.z);
                if (t.stationIndex === 0 && f.z === 0)old.ds = [(t.dir + 1) % 4, (t.dir + 3) % 4];
            });
        });
        maxH -= origin.z;
        minH -= origin.z;
        if (minH < - 2032 || maxH > 2032)return null;
        if (!v2 && open && (stationStart + r.station >= steps.length || r.mode === 2 && !steps.slice(0, stationStart).some(function(t){
            return t.lift;
        }) || r.mode === 35 && stationStart !== 0 || r.mode === 3 && stationStart === 0))return null;
        steps = steps.slice(stationStart).concat(steps.slice(0, stationStart));
        var vehicle = importVehicle(r, kind);
        if(v2&&r.vehicleKey&&!vehicle){
            var capability=engines.nativeCapabilities.nativeCapability(kind.type);
            if(capability&&capability.modeList.indexOf(r.mode)<0)return null;
        }
        var signature = engines.layoutOriginality.trackSignature(kind.type, steps) + '-library-' + r.mode;
        return {signature:signature, steps:steps, foot:foot, decor:[], a:0, b:0, station:stationLength, sourceStationStart:stationStart, stationGroups:groups.map(function(g){
                return {index:g.index, sourceIndex:g.sourceIndex, ports:g.steps.map(function(t){
                        return {x:t.x, y:t.y, z:t.z, dir:t.dir};
                    })};
            }), form:1, hill:Math.max(1, Math.round((maxH - minH) / 16)), height:maxH, wide:true, special:0, inversions:steps.filter(function(t){
                return engines.trackGeometry.inversionPiece(t.type);
            }).length, banked:steps.filter(function(t){
                return [22, 23, 44, 45].indexOf(t.type) >= 0;
            }).length, free:true, features:['local track library'], library:true, nativeImport:v2, libraryName:r.name, referenceRatings:Array.isArray(r.ratings)&&r.ratings.length===3?r.ratings.map(function(v){return v*10;}):null, librarySource:r.source, libraryVehicle:r.vehicleKey || '', libraryVehicleFallback:!!(v2&&r.vehicleKey&&!vehicle), vehicleObject:vehicle ? vehicle.index:null, operatingMode:r.mode, openTrack:open, frontCount:steps.length - stationStart, launchSpeed:r.operation || 14, operationSetting:r.operation};
    }

    // Build an optional adapted circuit with the same station and footprint endpoints.
    // Substitute an energy-checked airtime hill for a long run; never mutate source data.
    function adaptLibrary(kind, r, base){
        if (base.openTrack || r.mode !== 1 || !base.steps.length || r.format === 2 && (base.stationGroups.length !== 1 || base.sourceStationStart !== 0))return null;
        var ph = engines.physics.coasterPhysics(base);
        if (!ph.ok)return null;
        // Every iteration MUST advance. Native flat pieces with chain/cable flags
        // are not eligible for an airtime substitution. Starting a run on such
        // a piece used to leave end===i, then i=end-1 repeated it forever.
        for (var i = r.station; i < r.seq.length;){
            if (r.seq[i][0] !== 0 || r.format === 2 && (r.seq[i][1] & 192)){
                i++;
                continue;
            }
            var end = i + 1;
            while (end < r.seq.length && r.seq[end][0] === 0 && (r.format !== 2 || r.seq[end][1] === r.seq[i][1] && !(r.seq[end][1] & 192)))end++;
            if (end - i >= 10){
                for (var height = 2; height >= 1; height--){
                    var h = engines.trackMacros.airtimeMacro(height), len = h.seq.length;
                    if (len > end - i - 2)continue;
                    var copy = Object.assign({}, r, {seq:r.seq.slice(0, i).concat(h.seq.map(function(t){
                            return r.format === 2 ? [t, r.seq[i][1]]:[t, 0, 0];
                        }), r.seq.slice(i + len))});
                    var d = replayLocal(kind, copy);
                    if (!d || !engines.physics.coasterPhysics(d).ok)continue;
                    var original = base.steps[end - 1], changed = d.steps[end - 1];
                    if (original.x !== changed.x || original.y !== changed.y || original.z !== changed.z || original.dir !== changed.dir)continue;
                    d.adapted = true;
                    d.libraryName = r.name + ' (airtime adaptation)';
                    d.features = ['local track library', 'airtime adaptation'];
                    return d;
                }
            }
            i = end;
        }
        return null;
    }

    function libraryDesigns(kind){
        if (!engines.localTracks.localTracks || !engines.localTracks.localTracks.designs || typeof context.getTrackSegment !== 'function')return [];
        if (engines.libraryJobs.libraryIndexSource !== engines.localTracks.localTracks)engines.libraryJobs.clearLibraryJobs();
        var key = engines.libraryJobs.libraryCacheKey(kind);
        if (!Object.prototype.hasOwnProperty.call(localGeometryCache, key)){
            // Researching an unrelated ride or scenery must not invalidate previously replayed tracks.
            var prefix = kind.type + ':';
            Object.keys(localGeometryCache).forEach(function(k){
                if (k.indexOf(prefix) === 0 && k !== key){delete localGeometryCache[k];delete indexStats[k];}
            });
            engines.libraryJobs.libraryJobs = engines.libraryJobs.libraryJobs.filter(function(j){
                return j.kind.type !== kind.type || j.key === key;
            });
            var ds = [], records = engines.localTracks.localTracks.designs.filter(function(r){
                return (r.type === kind.type || Array.isArray(r.types) && r.types.indexOf(kind.type) >= 0) && importKind(r, kind);
            });
            // Index promising references earlier, with a bias toward accessible
            // layouts; still retain every record for subsequent rounds.
            records.sort(function(a,b){
                function rank(r){var v=r.ratings||[],e=v[0]||0,i=v[1]||0,n=v[2]||0;return e-Math.max(0,i-95)*2-Math.max(0,n-70)*2-Math.max(0,r.seq.length-80)*.035;}
                return rank(b)-rank(a)||a.seq.length-b.seq.length;
            });
            indexStats[key]={total:records.length,examined:0,accepted:0,substituted:0};
            localGeometryCache[key] = ds;
            if (engines.libraryJobs.mobileLibrary() && records.length)engines.libraryJobs.libraryJobs.push({key:key, kind:kind, records:records, at:0, items:ds, generation:state.generation});
            else records.forEach(function(r){
                var d = replayLocal(kind, r);
                recordReplay(key,r,d);
                if (d){
                    if (engines.coasterStrategy.adaptive()){
                        var a = adaptLibrary(kind, r, d);
                        if (a)ds.push(a);
                    }
                    ds.push(d);
                }
            });
        }
        return localGeometryCache[key];
    }

    registerInitializer(243, function () {
        localGeometryCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        adaptLibrary: adaptLibrary,
        availableLibraryDesigns: availableLibraryDesigns,
        libraryDesigns: libraryDesigns,
        get localGeometryCache() { return localGeometryCache; },
        set localGeometryCache(value) { localGeometryCache = value; },
        replayLocal: replayLocal,
        indexReport:indexReport,
        recordReplay:recordReplay,
        stationPiece: stationPiece,
        trackKnowledge: trackKnowledge
    });
}
