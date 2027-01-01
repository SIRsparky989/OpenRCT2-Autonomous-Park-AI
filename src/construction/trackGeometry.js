/*
 * Autonomous Park AI v0.22.0 – construction/trackGeometry
 * Owns track geometry responsibilities.
 * Explicit dependencies: buildVolume, coordinates, mapSurvey, nativeCapabilities, parkState, spatialFailures, topLevel, trackLibrary, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createTrackGeometryMotor(engines, registerInitializer) {
    "use strict";

    var descriptorCache,state,supportNotice={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reportSupport(kind,p,z,es){
        if(!kind||!engines.workScheduler.planningWork)return;
        var g=engines.mapSurvey.surface(es),b=engines.topLevel.supportEnvelope(kind,g,48);
        if(!b||z<=b.max)return;
        var cycle=state.generation+':'+state.cycles;
        if(supportNotice.cycle!==cycle)supportNotice={cycle:cycle};
        if(supportNotice[kind.type])return;
        supportNotice[kind.type]=true;
        state.trace.push('LOCAL HEIGHT '+(kind.name||kind.type)+': Z '+z+' exceeds '+b.max+' at '+engines.coordinates.key(p)+' (ground '+b.ground+'); seek lower or terrain-fitting geometry');
    }

    function sharedTrackTiles(design, origin, dir, z){
        var w = engines.workScheduler.workCell('cross:' + design.signature + ':' + engines.coordinates.key(origin) + ':' + dir + ':' + z), seen = w.seen || (w.seen = {});
        for (var i = w.i || 0; i < design.steps.length; i++){
            w.i = i;
            engines.workScheduler.workCheck();
            design.steps[i].parts.forEach(function(f){
                var p = engines.coordinates.translated(origin, engines.coordinates.rotate(f, dir)), h = z + f.z;
                if (engines.mapSurvey.elements(p.x, p.y).some(function(e){
                    return e.type === 'track' && !e.isGhost && typeof e.clearanceZ === 'number' && (h + 48 <= e.baseZ || h >= e.clearanceZ);
                }))seen[engines.coordinates.key(p)] = true;
            });
            w.i = i + 1;
        }
        return Object.keys(seen).length;
    }

    function designFits(design, origin, dir, z, kind){
        var w = engines.workScheduler.workCell('fit:' + (kind ? kind.type:'?') + ':' + design.signature + ':' + engines.coordinates.key(origin) + ':' + dir + ':' + z);
        if (w.done)return w.value;
        if (!w.checked){
            w.checked = true;
            if (kind && kind.dynamicNative && !engines.nativeCapabilities.nativeDesignAllowed(kind, design)){
                w.done = true;
                return w.value = false;
            }
        }
        var at = w.at || 0, part = w.part || 0;
        for (; at < design.steps.length; at++){
            var t = design.steps[at];
            if (part === 0 && kind && (engines.spatialFailures.rememberedTerrainReject(kind, {origin:origin, dir:dir}, z, t) || engines.spatialFailures.knownSupportProfile(kind, design, {origin:origin, dir:dir}, z, t, at))){
                w.done = true;
                return w.value = false;
            }
            for (; part < t.parts.length; part++){
                w.at = at;
                w.part = part;
                engines.workScheduler.workCheck();
                var f = t.parts[part], p = engines.coordinates.translated(origin, engines.coordinates.rotate(f, dir)), es = engines.mapSurvey.elements(p.x, p.y);
                if (engines.trackLibrary.stationPiece(t.type) && !(engines.mapSurvey.surface(es) || {}).hasOwnership || !engines.buildVolume.trackFootAllowed(kind, design, p, z + f.z, - 1, es)){
                    reportSupport(kind,p,z+f.z,es);
                    w.done = true;
                    return w.value = false;
                }
            }
            part = 0;
        }
        w.done = true;
        return w.value = true;
    }

    function descriptor(t){
        if (!Object.prototype.hasOwnProperty.call(descriptorCache, t)){
            try{
                descriptorCache[t] = context.getTrackSegment(t) || null;
            }catch (e){
                descriptorCache[t] = null;
            }
        }
        return descriptorCache[t];
    }

    function trackProfile(type){
        var inversions = [0, 1, 3, 15, 19, 44, 51, 55, 57, 62, 73, 90, 96, 97, 100, 101].indexOf(type) >= 0, bank = [0, 1, 3, 15, 17, 19, 44, 51, 52, 68, 90, 91, 92, 95, 96, 97, 99, 100, 101, 102].indexOf(type) >= 0;
        var pr = {type:type, name:({2:'suspended terrain', 3:'inverted inversions', 44:'vertical drop', 54:'hairpin mouse', 91:'hyper airtime', 92:'hyper twister', 15:'looping', 17:'mine train — height, drops, speed', 90:'LIM — launch, loops, twists', 99:'classic wooden — height, drops, speed', 102:'wooden twister — height, drops, speed', 19:'corkscrew', 51:'twister', 52:'wooden airtime', 68:'giga speed', 4:'junior', 95:'classic mini — compact terrain, drops and banking', 23:'flume'})[type] || 'gentle', bank:bank, inversions:inversions, cork:[3, 19, 44, 51, 90, 96, 97, 101].indexOf(type) >= 0, large:[44, 51, 68, 91, 92].indexOf(type) >= 0, water:type === 23, mouse:type === 54, airtime:[52, 68, 91, 92, 99, 102].indexOf(type) >= 0, vertical:type === 44};
        var c = engines.nativeCapabilities.nativeCapability(type);
        if (c){
            pr.bank = c.bank;
            pr.inversions = c.inversions;
            pr.preferInversions = inversions && c.inversions;
            pr.cork = c.cork;
            pr.vertical = c.vertical && (type === 44 || !c.circuit);
            pr.mouse = c.tight && !c.wide;
            pr.heartline = c.heartline;
            pr.canLift = c.lift;
        }
        return pr;
    }

    function isCork(t){
        return t >= 58 && t <= 61 || t >= 267 && t <= 270;
    }

    function trackCharacter(pr, steps){
        var inv = 0, cork = 0, streak = 0, repeat = 0, drop = 0, steep = 0, vertical = 0, run = 0;
        steps.forEach(function(t){
            var d = descriptor(t.type), isInv = inversionPiece(t.type);
            if (isInv){
                inv++;
                streak++;
                if (streak > 2)repeat += streak - 2;
            }else if (t.type === 0 || t.type === 4 || t.type === 10 || t.type === 11 || t.type === 127 || t.type === 42 || t.type === 43 || t.type === 22 || t.type === 23)streak = 0;
            if (isCork(t.type))cork++;
            if (d && d.endZ < d.beginZ && !isInv){
                run += d.beginZ - d.endZ;
                drop = Math.max(drop, run);
                if ([11, 13, 14, 127, 129, 131, 64, 65].indexOf(t.type) >= 0)steep += d.beginZ - d.endZ;
                if (t.type === 127)vertical += d.beginZ - d.endZ;
            }else if (!d || d.endZ > d.beginZ || isInv)run = 0;
        });
        var preferred = pr.type === 19 || pr.type === 90 || pr.type === 101 ? 4:pr.type === 3 || pr.type === 51 ? 4:pr.type === 15 ? 2:pr.vertical ? 3:0, corkTarget = pr.type === 19 || pr.type === 90 || pr.type === 101 ? 2:pr.type === 3 || pr.type === 51 ? 1:0;
        return {inv:inv, cork:cork, drop:drop, steep:steep, vertical:vertical, score:Math.min(inv, preferred) * 8 + Math.min(cork, corkTarget) * 7 - Math.pow(Math.max(0, inv - preferred), 2) * 9 - Math.pow(Math.max(0, cork - corkTarget), 2) * 12 - repeat * 8 + (pr.vertical ? Math.min(drop, 400) * .16 + Math.min(steep, 400) * .35 + Math.min(vertical, 320) * .45 - (steep < 64 ? 100:0):0)};
    }

    function macro(seq, lifts, name, weight){
        return {seq:seq, lifts:lifts || [], name:name, weight:weight || 0};
    }

    function nextTrack(n, m){
        var pos = {x:n.x, y:n.y}, d = n.d, h = n.h, used = {}, parts = [], steps = [], bank = n.bank || 0, slope = n.slope || 0, energy = n.energy || 0, floor = typeof n.floor === 'number' ? n.floor:0;
        for (var i = 0; i < m.seq.length; i++){
            var t = m.seq[i], seg = descriptor(t);
            if (!seg || !Number.isInteger(seg.beginDirection) || !Number.isInteger(seg.endDirection) || seg.beginDirection < 0 || seg.beginDirection > 7 || seg.endDirection < 0 || seg.endDirection > 7 || (d & 4) !== (seg.beginDirection & 4) || !seg.elements || !seg.elements.length)return null;
            var rotation = d & 3, diagonal = !!((seg.beginDirection | seg.endDirection) & 4);
            if (typeof seg.beginBank === 'number' && seg.beginBank !== bank || typeof seg.beginSlope === 'number' && seg.beginSlope !== slope)return null;
            if (m.lifts.indexOf(i) >= 0 && seg.allowsChainLift === false && !m.reverseLift)return null;
            var base = h - seg.beginZ, local = [], piece = {};
            for (var j = 0; j < seg.elements.length; j++){
                var e = seg.elements[j];
                if (e.x % 32 || e.y % 32 || !isFinite(e.z))return null;
                var f = engines.coordinates.translated(pos, engines.coordinates.rotate({x:e.x / 32, y:e.y / 32}, rotation)), zz = base + e.z, k = engines.coordinates.key(f);
                if (zz < floor || zz > 640 || Math.abs(f.x) > 72 || Math.abs(f.y) > 72)return null;
                var intervals = (n.used[k] || []).concat(used[k] || []), prev = steps.length ? steps[steps.length - 1]:n.steps[n.steps.length - 1];
                // Adjacent diagonal transition pieces may share a tile quadrant.
                // Only excuse the immediately preceding piece's one occupied level;
                // older/crossing occupancy still blocks. Native action decides exact clearance.
                if (prev && (diagonal || prev.diagonalTransition)){
                    var adjacent = (prev.parts || []).filter(function(q){
                        return engines.coordinates.key(q) === k;
                    }).map(function(q){
                        return q.z;
                    });
                    adjacent.forEach(function(q){
                        var ix = intervals.lastIndexOf(q);
                        if (ix >= 0)intervals.splice(ix, 1);
                    });
                }
                if (intervals.some(function(v){
                    return Math.abs(v - zz) < (n.clearance || 48);
                }))return null;
                (piece[k] || (piece[k] = [])).push(zz);
                local.push({x:f.x, y:f.y, z:zz});
                parts.push({x:f.x, y:f.y, z:zz, ds:t === 1 && zz === 0 ? [(d + 1) % 4, (d + 3) % 4]:[]});
            }
            Object.keys(piece).forEach(function(k){
                used[k] = (used[k] || []).concat(piece[k]);
            });
            if (diagonal && n.steps.concat(steps).some(function(q){
                return q.x === pos.x && q.y === pos.y && q.z === base && q.dir === rotation && !!q.diagonal === !!(d & 4);
            }))return null;
            steps.push({x:pos.x, y:pos.y, z:base, dir:rotation, diagonal:!!(d & 4), diagonalTransition:diagonal, type:t, parts:local, lift:m.lifts.indexOf(i) >= 0});
            var off = engines.coordinates.rotate({x:seg.endX / 32, y:seg.endY / 32}, rotation);
            d = ((rotation + (seg.endDirection & 3) - (seg.beginDirection & 3) + 4) % 4) | (seg.endDirection & 4);
            pos = engines.coordinates.translated(pos, off);
            if (!(d & 4))pos = engines.coordinates.add(pos, d);
            var newH = base + seg.endZ;
            // Approximate energy, not a physical simulation. Inversions require a preceding descent.
            var lift = m.lifts.indexOf(i) >= 0, loss = 0.65 + Math.max(0, seg.elements.length - 1) * 0.20;
            energy = lift ? Math.max(energy, 10):energy + (h - newH) * .5 - loss;
            if (!lift && newH > h && energy < 2 && t !== 1)return null;
            if (inversionPiece(t) && energy < 12)return null;
            if (inversionPiece(t))energy -= 4;
            if (newH < floor || newH > 512)return null;
            h = newH;
            bank = typeof seg.endBank === 'number' ? seg.endBank:0;
            slope = typeof seg.endSlope === 'number' ? seg.endSlope:0;
        }
        if (!m.openEnd && (bank || slope || (d & 4)))return null;
        var merged = {};
        Object.keys(n.used).forEach(function(k){
            merged[k] = n.used[k];
        });
        Object.keys(used).forEach(function(k){
            merged[k] = (merged[k] || []).concat(used[k]);
        });
        return {x:pos.x, y:pos.y, d:d, h:h, bank:bank, slope:slope, energy:energy, floor:floor, clearance:n.clearance, used:merged, steps:n.steps.concat(steps), foot:n.foot.concat(parts), names:n.names.concat([m.name]), value:n.value + (m.weight > 0 ? m.weight / (1 + n.names.filter(function(x){
                return x === m.name;
            }).length):m.weight)};
    }

    function inversionPiece(t){
        var d = descriptor(t);
        return d && typeof d.countsAsInversion === 'boolean' ? d.countsAsInversion:t === 40 || t === 41 || t >= 52 && t <= 61 || t >= 174 && t <= 177 || t >= 183 && t <= 186 || t >= 267 && t <= 282;
    }

    function coasterHeightRange(type){
        return ({2:[7, 11], 3:[16, 23], 44:[19, 25], 54:[4, 7], 91:[21, 27], 92:[21, 28], 4:[4, 7], 95:[4, 7], 17:[7, 11], 52:[9, 15], 99:[9, 15], 15:[15, 21], 19:[15, 22], 51:[16, 23], 68:[18, 25]})[type] || [3, 6];
    }

    registerInitializer(239, function () {
        descriptorCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        coasterHeightRange: coasterHeightRange,
        descriptor: descriptor,
        designFits: designFits,
        inversionPiece: inversionPiece,
        isCork: isCork,
        macro: macro,
        nextTrack: nextTrack,
        sharedTrackTiles: sharedTrackTiles,
        trackCharacter: trackCharacter,
        trackProfile: trackProfile
    });
}
