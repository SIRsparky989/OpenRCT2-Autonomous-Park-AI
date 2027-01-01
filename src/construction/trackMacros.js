/*
 * Autonomous Park AI v0.22.0 – construction/trackMacros
 * Owns track macros responsibilities.
 * Explicit dependencies: localTracks, trackGeometry, trackLibrary, trackVocabulary
 * Private variables and functions remain in this motor closure.
 */
function createTrackMacrosMotor(engines, registerInitializer) {
    "use strict";

    var motifCache;

    function learnedMacros(pr){
        var observed=engines.trackCreativity.observedMacros(pr);
        if (motifCache[pr.type])return observed.concat(motifCache[pr.type]);
        var v = engines.localTracks.localTracks && engines.trackVocabulary.observedVocabulary[pr.type], out = [], seen = {};
        if (!v)return observed;
        v.motifs.forEach(function(seq){
            if(seq.some(engines.trackControls.control))return;
            var ds = seq.map(engines.trackGeometry.descriptor), first = ds[0], last = ds[ds.length - 1];
            if (ds.some(function(d){
                return !d;
            }) || (first.beginDirection & 4) || (last.endDirection & 4) || first.beginBank || first.beginSlope || last.endBank || last.endSlope)return;
            if (seq.some(engines.trackGeometry.inversionPiece) && !pr.inversions)return;
            for (var i = 1; i < ds.length; i++)if ((ds[i - 1].endDirection & 4) !== (ds[i].beginDirection & 4) || ds[i - 1].endBank !== ds[i].beginBank || ds[i - 1].endSlope !== ds[i].beginSlope)return;
            var diagonal = ds.some(function(d){
                return !!((d.beginDirection | d.endDirection) & 4);
            }), dz = ds.reduce(function(n, d){
                return n + d.endZ - d.beginZ;
            }, 0), id = seq[0] + ":" + seq[seq.length - 1] + ":" + Math.sign(dz) + ":" + diagonal;
            if (seen[id])return;
            seen[id] = true;
            out.push(engines.trackGeometry.macro(seq, [], diagonal ? "learned diagonal course":"learned contour course", diagonal ? 13:10));
        });
        out.sort(function(a, b){
            return Number(b.name.indexOf("diagonal") >= 0) - Number(a.name.indexOf("diagonal") >= 0);
        });
        motifCache[pr.type]=out.slice(0,12);
        return observed.concat(motifCache[pr.type]);
    }

    function dynamicTrackMoves(pr, n, seed){
        var v = engines.localTracks.localTracks && engines.trackVocabulary.observedVocabulary[pr.type];
        if (!v)return [];
        var out = [];
        v.pieces.forEach(function(t){
            var d = engines.trackGeometry.descriptor(t);
            if (!d || (d.beginDirection & 4) !== (n.d & 4) || (d.beginBank || 0) !== (n.bank || 0) || (d.beginSlope || 0) !== (n.slope || 0) || (!pr.inversions && engines.trackGeometry.inversionPiece(t)))return;
            if (t === 0 || engines.trackLibrary.stationPiece(t) || engines.trackControls.control(t))return;
            var dz = d.endZ - d.beginZ, di = !!((d.beginDirection | d.endDirection) & 4), turn = (d.endDirection & 3) !== (d.beginDirection & 3), m = engines.trackGeometry.macro([t], [], "dynamic native " + t, (di ? 5:0) + (turn ? 3:0) + (dz ? 3:0));
            m.openEnd = true;
            out.push(m);
        });
        out.sort(function(a, b){
            return b.weight - a.weight;
        });
        var off = seed % Math.max(1, out.length);
        return out.slice(0, 3).concat(out.slice(off).concat(out.slice(0, off)).filter(function(m){
            return out.slice(0, 3).indexOf(m) < 0;
        }).slice(0, 4));
    }

    function hillMacro(h, steep){
        var seq = [6], lift = [0];
        for (var i = 0; i < h; i++){
            lift.push(seq.length);
            seq.push(4);
        }
        lift.push(seq.length);
        seq.push(9, 0, 12);
        for (i = 0; i < h; i++)seq.push(10);
        seq.push(15);
        return engines.trackGeometry.macro(seq, lift, 'lift/drop ' + h, 8 + h);
    }

    function steepHill(h){
        var seq = [6], lift = [0];
        for (var i = 0; i < h; i++){
            lift.push(seq.length);
            seq.push(4);
        }
        lift.push(seq.length);
        seq.push(9, 0, 12, 13);
        var base = 0, ok = true;
        seq.concat([14, 15]).forEach(function(t){
            var d = engines.trackGeometry.descriptor(t);
            if (!d)ok = false; else base += d.endZ - d.beginZ;
        });
        var d60 = engines.trackGeometry.descriptor(11), d25 = engines.trackGeometry.descriptor(10);
        if (!ok || !d60 || !d25 || d25.endZ === d25.beginZ)return null;
        var best = null;
        for (var v = 1; v <= h; v++){
            var u = - (base + v * (d60.endZ - d60.beginZ)) / (d25.endZ - d25.beginZ);
            if (u >= 0 && u % 1 === 0 && u <= h){
                var trial = seq.concat(Array(v).fill(11), [14], Array(u).fill(10), [15]);
                if (!best || trial.length < best.seq.length)best = engines.trackGeometry.macro(trial, lift, 'steep drop ' + h, 25);
            }
        }
        return best;
    }

    function verticalHill(h){
        var seq = [6], lift = [0];
        for (var i = 0; i < h; i++){
            lift.push(seq.length);
            seq.push(4);
        }
        lift.push(seq.length);
        seq.push(9, 0, 12, 13, 131);
        var base = 0, ok = true;
        seq.concat([129, 14, 15]).forEach(function(t){
            var d = engines.trackGeometry.descriptor(t);
            if (!d)ok = false; else base += d.endZ - d.beginZ;
        });
        var dv = engines.trackGeometry.descriptor(127), d25 = engines.trackGeometry.descriptor(10);
        if (!ok || !dv || !d25 || dv.endZ >= dv.beginZ || d25.endZ >= d25.beginZ)return null;
        // Match the exact lift elevation while preferring the longest legal vertical section. A short 25-degree tail may resolve the residual height.
        for (var v = 20; v >= 1; v--){
            var u = - (base + v * (dv.endZ - dv.beginZ)) / (d25.endZ - d25.beginZ);
            if (u >= 0 && u % 1 === 0 && u <= h)return engines.trackGeometry.macro(seq.concat(Array(v).fill(127), [129, 14], Array(u).fill(10), [15]), lift, 'vertical drop ' + h, 35);
        }
        return null;
    }

    function airtimeMacro(h){
        var seq = [6];
        for (var i = 0; i < h; i++)seq.push(4);
        seq.push(9, 12);
        for (i = 0; i < h; i++)seq.push(10);
        seq.push(15);
        return engines.trackGeometry.macro(seq, [], 'airtime hill ' + h, 8 + h);
    }

    function freeMacros(pr){
        var m = [engines.trackGeometry.macro([0], [], 'straight', 0), engines.trackGeometry.macro([0, 0, 0], [], 'straight run', 0), engines.trackGeometry.macro([42], [], 'left', 1), engines.trackGeometry.macro([43], [], 'right', 1)];
        m.push(engines.trackGeometry.macro([0, 0, 0, 0, 0], [], 'straight long', 0), engines.trackGeometry.macro([0, 0, 0, 0, 0, 0, 0], [], 'straight long', 0));
        if (pr.bank){
            m.push(engines.trackGeometry.macro([18, 44, 20], [], 'banked left', 7), engines.trackGeometry.macro([19, 45, 21], [], 'banked right', 7), engines.trackGeometry.macro([18, 22, 20], [], 'wide banked left', 7), engines.trackGeometry.macro([19, 23, 21], [], 'wide banked right', 7), engines.trackGeometry.macro([38], [], 'S left', 4), engines.trackGeometry.macro([39], [], 'S right', 4));
        }
        if (pr.inversions)m.push(engines.trackGeometry.macro([6, 40, 15], [], 'left loop', 13), engines.trackGeometry.macro([6, 41, 15], [], 'right loop', 13));
        if (pr.cork)m.push(engines.trackGeometry.macro([58, 61], [], 'corkscrew pair L/R', 20), engines.trackGeometry.macro([59, 60], [], 'corkscrew pair R/L', 20), engines.trackGeometry.macro([183, 186], [], 'opposite large half loops', 22), engines.trackGeometry.macro([184, 185], [], 'opposite large half loops', 22), engines.trackGeometry.macro([271, 274], [], 'opposite medium half loops', 20), engines.trackGeometry.macro([272, 273], [], 'opposite medium half loops', 20), engines.trackGeometry.macro([56, 60], [], 'half loop to corkscrew', 17), engines.trackGeometry.macro([56, 61], [], 'half loop to corkscrew', 17));
        if ([44, 51].indexOf(pr.type) >= 0)m.push(engines.trackGeometry.macro([275, 278], [], 'zero-G pair', 18), engines.trackGeometry.macro([276, 277], [], 'zero-G pair', 18));
        if (pr.bank && pr.type !== 3){
            m.push(engines.trackGeometry.macro([18, 87, 20], [], 'ascending banked helix L', 8), engines.trackGeometry.macro([19, 88, 21], [], 'ascending banked helix R', 8), engines.trackGeometry.macro([18, 89, 20], [], 'descending banked helix L', 8), engines.trackGeometry.macro([19, 90, 21], [], 'descending banked helix R', 8));
        }
        if (pr.airtime || pr.type === 17 || pr.type === 51 || pr.type === 2 || pr.mouse)m.push(hillMacro(1), hillMacro(2), airtimeMacro(1), airtimeMacro(2));
        if (pr.type === 4)m.push(airtimeMacro(1), airtimeMacro(2), hillMacro(1), hillMacro(2));
        if (pr.airtime)m.push(airtimeMacro(3), airtimeMacro(4), airtimeMacro(5));
        if (pr.type === 91)m.push(airtimeMacro(6), airtimeMacro(7));
        if (pr.type === 92)m.push(engines.trackGeometry.macro([18, 44, 32, 22, 20], [], 'hyper twister sustained turn', 22), engines.trackGeometry.macro([19, 45, 33, 23, 21], [], 'hyper twister sustained turn', 22));
        if (pr.mouse)m.push(engines.trackGeometry.macro([50], [], 'hairpin left', 12), engines.trackGeometry.macro([51], [], 'hairpin right', 12));
        if (pr.type === 2)m.push(engines.trackGeometry.macro([38], [], 'swing left', 7), engines.trackGeometry.macro([39], [], 'swing right', 7));
        if ([3, 19, 44, 51].indexOf(pr.type) >= 0)m.push(engines.trackGeometry.macro([267, 270], [], 'large corkscrew pair', 25), engines.trackGeometry.macro([268, 269], [], 'large corkscrew pair', 25));
        if ([3, 19, 44, 51, 91, 92].indexOf(pr.type) >= 0)m.push(engines.trackGeometry.macro([18, 102, 20], [], 'quarter helix up left', 14), engines.trackGeometry.macro([19, 103, 21], [], 'quarter helix up right', 14), engines.trackGeometry.macro([18, 104, 20], [], 'quarter helix down left', 14), engines.trackGeometry.macro([19, 105, 21], [], 'quarter helix down right', 14));
        if (pr.bank)m.push(engines.trackGeometry.macro([18, 32, 22, 32, 20], [], 'sustained bank left', 14), engines.trackGeometry.macro([19, 33, 23, 33, 21], [], 'sustained bank right', 14));
        if (pr.type === 52)m.push(engines.trackGeometry.macro([117], [], 'water splash', 9));
        if (pr.airtime || pr.type === 17){
            m.push(engines.trackGeometry.macro([6, 4, 4, 4, 9], [0, 1, 2, 3, 4], 'elevated return lift', 8), engines.trackGeometry.macro([12, 10, 10, 10, 15], [], 'elevated return drop', 8));
        }
        if (pr.type === 23)m.push(hillMacro(1), hillMacro(2));
        return m.concat(learnedMacros(pr));
    }

    registerInitializer(264, function () {
        motifCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        airtimeMacro: airtimeMacro,
        dynamicTrackMoves: dynamicTrackMoves,
        freeMacros: freeMacros,
        hillMacro: hillMacro,
        learnedMacros: learnedMacros,
        steepHill: steepHill,
        verticalHill: verticalHill
    });
}
