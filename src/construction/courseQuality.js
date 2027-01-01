/*
 * Autonomous Park AI v0.22.0 – construction/courseQuality
 * Owns course quality responsibilities.
 * Explicit dependencies: coasterStrategy, coordinates, layoutOriginality, nativeCapabilities, parkState, scenario, trackGeometry, trackKnowledge, trackLibrary
 * Private variables and functions remain in this motor closure.
 */
function createCourseQualityMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Geometry scoring: a longer oval is still an oval. Count changes of turn hand,
    // distinct vertical peaks, crossings at different heights, and track transitions.
    function designMetrics(d){
        var steps = engines.layoutOriginality.orderedTrack(d), turns = [], runs = 0, longest = 0, peaks = 0, up = false, previousZ = 0, banked = 0, tiles = {}, crossings = {}, hist = {}, unique = {}, n = steps.length;
        for (var i = 0; i < n; i++){
            var t = steps[i], next = d.openTrack && i === n - 1 ? t:steps[(i + 1) % n], delta = (next.dir - t.dir + 4) % 4;
            if (delta === 1 || delta === 3)turns.push(delta === 1 ? 'L':'R'); else if (delta === 2)turns.push('U');
            // Native S-bends change both hands even though their exit heading is unchanged.
            if (delta === 0 && t.type === 38)turns.push('L', 'R'); else if (delta === 0 && t.type === 39)turns.push('R', 'L');
            if (t.type === 0){
                runs++;
                longest = Math.max(longest, runs);
            }else runs = 0;
            if ([22, 23, 44, 45, 87, 88, 89, 90, 91, 92, 93, 94, 102, 103, 104, 105, 217, 218, 219, 220, 221, 222, 223, 224].indexOf(t.type) >= 0)banked++;
            if (t.z > previousZ)up = true; else if (t.z < previousZ && up){
                peaks++;
                up = false;
            }
            previousZ = t.z;
            unique[t.type] = true;
            var token = t.type + ':' + next.type + ':' + steps[d.openTrack ? Math.min(i + 2, n - 1):(i + 2) % n].type;
            hist[token] = (hist[token] || 0) + 1;
            (t.parts || []).forEach(function(f){
                var k = engines.coordinates.key(f), old = tiles[k] || (tiles[k] = []);
                if (old.some(function(v){
                    return v.i !== i && Math.abs(v.z - f.z) >= 48;
                }))crossings[k] = true;
                old.push({i:i, z:f.z});
            });
        }
        var switches = 0;
        for (var j = 1; j < turns.length; j++)if (turns[j] !== turns[j - 1])switches++;
        if (!d.openTrack && turns.length > 1 && turns[0] !== turns[turns.length - 1])switches++;
        var left = turns.filter(function(x){
            return x === 'L';
        }).length, right = turns.filter(function(x){
            return x === 'R';
        }).length;
        var crossingCount = Object.keys(crossings).length, inv = d.inversions || 0;
        var oval = !d.openTrack && turns.length === 4 && (!left || !right) && peaks <= 1 && !inv && !crossingCount;
        var complexity = Math.min(100, Math.min(24, switches * 4) + Math.min(14, Math.max(0, turns.length - 4) * 2) + Math.min(14, peaks * 5) + Math.min(16, inv * 4) + Math.min(12, banked * 2) + Math.min(12, crossingCount * 4) + Math.min(8, Object.keys(unique).length));
        if (oval)complexity = Math.min(complexity, 15);
        Object.keys(hist).forEach(function(k){
            hist[k] /= Math.max(1, n);
        });
        return {diagonal:steps.filter(function(t){
                var seg = engines.trackGeometry.descriptor(t.type);
                return seg && !!((seg.beginDirection | seg.endDirection) & 4);
            }).length, complexity:complexity, oval:oval, left:left, right:right, switches:switches, peaks:peaks, banked:banked, crossings:crossingCount, longest:longest, turns:turns.join(''), hist:hist};
    }

    // Separate true course character from ordinary geometric complexity.
    // Track descriptor heights are native units; 16 units = 1.5m.
    function courseStats(steps){
        var turns = [], events = [], drops = [], rises = [], kind = '', dzSum = 0, riseSinceDrop = 0, flatSinceDrop = 0, liftGroups = 0, liftParts = 0, longestFlat = 0, flat = 0, inv = 0, realBank = 0, plain = 0, station = 0, missing = 0, diagonal = 0, offsets = 0;
        function flush(){
            if (kind === 'D' && dzSum > 0){
                // A flat connector or a small downward curve in a long
                // descent must not manufacture a second separate drop.
                if (drops.length && riseSinceDrop < 16 && flatSinceDrop < 3)drops[drops.length - 1] += dzSum;
                else if (dzSum >= 16){
                    drops.push(dzSum);
                    events.push('D');
                }
                riseSinceDrop = 0;
                flatSinceDrop = 0;
            }
            if (kind === 'G' && dzSum >= 16){
                rises.push(dzSum);
                events.push('G');
            }
            if (kind === 'P'){
                liftGroups++;
                events.push('P');
            }
            kind = '';
            dzSum = 0;
        }
        (steps || []).forEach(function(t){
            var seg = engines.trackGeometry.descriptor(t.type);
            if (!seg){
                missing++;
                return;
            }
            if (engines.trackLibrary.stationPiece(t.type)){
                station++;
                flush();
                flat = 0;
                return;
            }
            var dz = seg.endZ - seg.beginZ, di = ((seg.endDirection & 3) - (seg.beginDirection & 3) + 4) % 4, iv = engines.trackGeometry.inversionPiece(t.type);
            if ((seg.beginDirection | seg.endDirection) & 4)diagonal++;
            var next = t.lift ? 'P':!iv && dz < 0 ? 'D':!iv && dz > 0 ? 'G':'';
            if (next !== kind){
                flush();
                kind = next;
            }
            if (next)dzSum += Math.abs(dz);
            if (dz > 0 && !iv)riseSinceDrop += dz; else if (!dz && !iv && !t.lift)flatSinceDrop += Math.min(3, (seg.elements || []).length || 1);
            if (t.lift)liftParts++;
            if (t.type === 38 || t.type === 39)offsets++;
            if (t.type === 0){
                plain++;
                flat++;
                longestFlat = Math.max(longestFlat, flat);
            }else flat = 0;
            if (iv){
                inv++;
                events.push('I');
            }
            else if (di === 1 || di === 3 || di === 2){
                var hand = di === 1 ? 'L':di === 3 ? 'R':'U';
                turns.push(hand);
                events.push(hand);
                if (seg.beginBank || seg.endBank)realBank++;
            }
        });
        flush();
        var left = turns.filter(function(t){
            return t === 'L';
        }).length, right = turns.filter(function(t){
            return t === 'R';
        }).length;
        var switches = 0;
        for (var i = 1; i < turns.length; i++)if (turns[i] !== turns[i - 1])switches++;
        var n = Math.max(1, (steps || []).length - station), turnKey = turns.join(''), eventKey = events.join('');
        function mirror(x){
            return x.replace(/L|R/g, function(c){
                return c === 'L' ? 'R':'L';
            });
        }
        function canonical(x){
            var m = mirror(x);
            return x < m ? x:m;
        }
        var substantial = drops.filter(function(x){
            return x >= 32;
        }).length;
        return {diagonal:diagonal, drops:drops.length, substantial:substantial, dropUnits:drops, maxDrop:Math.max.apply(null, [0].concat(drops)), gravityRises:rises.length, actualLeft:left, actualRight:right, actualTurns:turns.length, switches:switches, inversions:inv, bankedTurns:realBank, liftGroups:liftGroups, liftRatio:liftParts / n, flatRatio:plain / n, longestFlat:longestFlat, turnKey:canonical(turnKey), eventKey:canonical(eventKey), offsets:offsets, perimeter:turns.length <= 4 && (!left || !right) && turns.indexOf('U') < 0, missing:missing};
    }

    function courseFromMetrics(m){
        if (!m)return null;
        if (m.course)return m.course;
        if (!m.sequence || !m.sequence.length)return null;
        var steps = m.sequence.filter(function(t){
            return t.indexOf('mode:') !== 0;
        }).map(function(t){
            var a = t.split(':');
            return {type: + a[0], lift:a[1] === '1'};
        });
        var c = courseStats(steps);
        if (c.missing)return null;
        m.course = c;
        return c;
    }

    function compactCoasterType(type){
        var c = engines.nativeCapabilities.nativeCapability(type);
        return c ? c.support <= 16 || c.tight && !c.wide:[4, 54, 94, 95].indexOf(type) >= 0;
    }

    function coasterCourseQuality(kind, d){
        if (!d || kind.cat !== 'rollercoaster' || d.openTrack)return {ok:true, score:0, reason:'specialised or non-coaster'};
        var m = d.metrics || (d.metrics = designMetrics(d)), c = m.course || (m.course = courseStats(d.steps)), small = compactCoasterType(kind.type), pr = engines.trackGeometry.trackProfile(kind.type);
        if (c.missing)return {ok:false, score:0, reason:'missing native course descriptor', course:c};
        // A meaningful second descent must be distinct from the main drop.
        // Small coasters may use modest hills; a vertical/inversion profile is
        // evaluated by its characteristic element rather than forcing airtime.
        if (pr.heartline){
            var rolls = d.steps.filter(function(t){
                return engines.nativeCapabilities.nativePieceGroups(t.type).indexOf('heartlineRoll') >= 0;
            }).length, transfers = d.steps.filter(function(t){
                return engines.nativeCapabilities.nativePieceGroups(t.type).indexOf('heartlineTransfer') >= 0;
            }).length;
            return {ok:rolls > 0 && transfers === 2 && c.maxDrop >= 48, score:rolls * 28 + c.maxDrop * .2, reason:'layered heartline course', course:c};
        }
        var enoughDrops = small ? c.drops >= 2:c.substantial >= 2;
        var special = !!(c.inversions && c.maxDrop >= 48 || pr.vertical && c.maxDrop >= 96 && engines.trackGeometry.trackCharacter(pr, d.steps).steep >= 64);
        var realTurns = !!(c.actualLeft && c.actualRight), layered = !c.perimeter && m.crossings > 0, distributed = realTurns || layered || special;
        // S-bends have unchanged exit heading. They are useful decoration,
        // never evidence that a four-corner loop became a diverse route.
        var shapeOK = !!(special || !c.perimeter && distributed);
        var ok = shapeOK && (enoughDrops || special);
        var score = Math.min(5, c.substantial) * 14 + Math.min(4, c.drops - c.substantial) * 6 + Math.min(4, c.gravityRises) * 11 + Math.min(5, c.switches) * 5 + Math.min(6, c.bankedTurns) * 3 + Math.min(3, m.crossings) * 6 + Math.min(4, c.inversions) * 10 + Math.min(c.maxDrop * .09375, 28) * .65 - Math.max(0, c.liftGroups - 1) * 12 - Math.max(0, c.flatRatio - .35) * 40 - Math.max(0, c.longestFlat - (small ? 7:13)) * 1.6;
        score += engines.trackKnowledge.signatureCharacter(pr, d.steps, m) * .45;
        return {ok:!!ok, score:score, reason:ok ? 'distributed course':!shapeOK ? 'perimeter/undifferentiated route: no genuine opposite turns or characteristic geometry':'insufficient separate descents', shapeOK:shapeOK, course:c};
    }

    function enforceCourse(kind, d){
        // Native legality, connectivity and the actual test own acceptance.
        // Predicted course quality remains a ranking signal.
        return true;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        coasterCourseQuality: coasterCourseQuality,
        compactCoasterType: compactCoasterType,
        courseFromMetrics: courseFromMetrics,
        courseStats: courseStats,
        designMetrics: designMetrics,
        enforceCourse: enforceCourse
    });
}
