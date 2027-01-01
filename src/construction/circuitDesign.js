/*
 * Autonomous Park AI v0.22.0 – construction/circuitDesign
 * Owns circuit design responsibilities.
 * Explicit dependencies: coordinates, designCache
 * Private variables and functions remain in this motor closure.
 */
function createCircuitDesignMotor(engines, registerInitializer) {
    "use strict";

    function circuit(a, b, station, form, hill, wide, special){
        a = a || 4;
        b = b || 2;
        station = station || 3;
        form = form || 0;
        hill = hill || 0;
        wide = wide || false;
        special = special || 0;
        var signature = a + 'x' + b + '-s' + station + (form ? '-bend' + form:'') + (hill ? '-hill' + hill:'') + (wide ? '-wide':'') + (special ? '-inversion' + special:'');
        if (engines.designCache.designCache[signature])return engines.designCache.designCache[signature];
        if (typeof context.getTrackSegment !== 'function' || typeof map.getTrackIterator !== 'function')return null;
        var seq = [], liftIndices = {}, L = wide ? 42:50, R = wide ? 43:51;
        function climb(t){
            liftIndices[seq.length] = true;
            seq.push(t);
        }
        function inversion(){
            if (special === 1 || special === 2){
                seq.push(6, special === 1 ? 40:41, 15);
            }else if (special === 3 || special === 4){
                seq.push(special === 3 ? 58:59, special === 3 ? 61:60);
            }
        }
        function straight(n){
            for (var k = 0; k < n; k++)seq.push(0);
        }
        // Rectangular or stepped outline. A right/left offset is added on two opposing sides,
        // so net displacement cancels. Runtime descriptors validate every occupied tile and closure.
        for (var side = 0; side < 4; side++){
            var length = side % 2 ? b:a;
            if (side === 0){
                for (var k = 0; k < station; k++)seq.push(1);
                straight(length - station);
            }
            else if (hill && side === 1){
                climb(6);
                for (var k = 0; k < hill; k++)climb(4);
                climb(9);
                straight(1);
                seq.push(12);
                for (var k = 0; k < hill; k++)seq.push(10);
                seq.push(15);
                straight(length - (2 * hill + 5));
            }
            else if (form && side === 2){
                straight(length);
                seq.push(R);
                straight(form);
                seq.push(L);
            }
            else straight(length);
            // Mirror the offset on the station side after the station. Opposing sides use the same local offset.
            if (form && side === 0){
                seq.push(R);
                straight(form);
                seq.push(L);
            }
            // Match side 0's straight length on opposite side; offsets are identical.
            if (special && (side === 1 || side === 3))inversion();
            seq.push(L);
        }
        if (hill && b < 2 * hill + 5)return null;
        var p = {x:0, y:0}, d = 0, h = 0, steps = [], foot = [], seen = {}, maxHeight = 0;
        for (var i = 0; i < seq.length; i++){
            var t = seq[i], seg = context.getTrackSegment(t);
            if (!seg || seg.beginDirection !== 0 || seg.endDirection > 3 || !seg.elements || !seg.elements.length || !isFinite(seg.beginZ) || !isFinite(seg.endZ))return null;
            var base = h - seg.beginZ, parts = [], pieceTiles = {};
            for (var j = 0; j < seg.elements.length; j++){
                var e = seg.elements[j];
                if (!isFinite(e.x) || !isFinite(e.y) || !isFinite(e.z) || e.x % 32 || e.y % 32)return null;
                var f = engines.coordinates.translated(p, engines.coordinates.rotate({x:e.x / 32, y:e.y / 32}, d));
                var zz = base + e.z;
                if (zz < 0 || seen[engines.coordinates.key(f)])return null;
                maxHeight = Math.max(maxHeight, zz);
                parts.push({x:f.x, y:f.y, z:zz});
                // A vertical loop occupies several heights on the same tile within ONE native piece.
                if (!pieceTiles[engines.coordinates.key(f)]){
                    pieceTiles[engines.coordinates.key(f)] = {x:f.x, y:f.y, z:zz, ds:t === 1 && zz === 0 ? [(d + 1) % 4, (d + 3) % 4]:[]};
                    foot.push(pieceTiles[engines.coordinates.key(f)]);
                }else pieceTiles[engines.coordinates.key(f)].z = Math.min(pieceTiles[engines.coordinates.key(f)].z, zz);
            }
            Object.keys(pieceTiles).forEach(function(k){
                seen[k] = true;
            });
            steps.push({x:p.x, y:p.y, z:base, dir:d, type:t, parts:parts, lift:!!liftIndices[i]});
            var off = engines.coordinates.rotate({x:seg.endX / 32, y:seg.endY / 32}, d);
            d = (d + seg.endDirection) % 4;
            p = engines.coordinates.add(engines.coordinates.translated(p, off), d);
            h = base + seg.endZ;
            if (h < 0 || h > (hill > 3 ? 512:special ? 192:96))return null;
        }
        if (!engines.coordinates.same(p, {x:0, y:0}) || d !== 0 || h !== 0)return null;
        var xs = foot.map(function(t){
            return t.x;
        }), ys = foot.map(function(t){
            return t.y;
        }), decor = [];
        for (var x = Math.min.apply(null, xs) + 1; x < Math.max.apply(null, xs); x++)for (var y = Math.min.apply(null, ys) + 1; y < Math.max.apply(null, ys); y++)if (!seen[engines.coordinates.key({x:x, y:y})])decor.push({x:x, y:y});
        return engines.designCache.designCache[signature] = {signature:signature, steps:steps, foot:foot, decor:decor, a:a, b:b, station:station, form:form, hill:hill, height:maxHeight, wide:wide, special:special, inversions:special ? (special <= 2 ? 2:4):0};
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        circuit: circuit
    });
}
