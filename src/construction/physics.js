/*
 * Autonomous Park AI v0.22.0 – construction/physics
 * Owns physics responsibilities.
 * Explicit dependencies: nativeCapabilities, trackGeometry
 * Private variables and functions remain in this motor closure.
 */
function createPhysicsMotor(engines, registerInitializer) {
    "use strict";

    // z in native map coordinates: 8 coordinates = one 0.75m height unit.
    // Approximate remaining kinetic energy as metres of equivalent head, not native vehicle physics.
    function coasterPhysics(d){
        var head = 2.5, maxDrop = 0, peak = 0, firstDrop = 0, invs = 0, minimum = Infinity, fastFlat = 0, wastedLift = 0, fastStraight = 0, maxHead = 2.5, reason = '', steps = d.steps || [];
        for (var i = 0; i < steps.length; i++){
            var t = steps[i], seg = engines.trackGeometry.descriptor(t.type);
            if (!seg)return {ok:false, reason:'missing native geometry'};
            var start = (t.z + seg.beginZ) * .09375, end = (t.z + seg.endZ) * .09375, crest = Math.max(start, end), inv = engines.trackGeometry.inversionPiece(t.type);
            (t.parts || []).forEach(function(f){
                crest = Math.max(crest, f.z * .09375);
            });
            peak = Math.max(peak, start, end);
            maxDrop = Math.max(maxDrop, peak - end);
            if (!invs)firstDrop = Math.max(firstDrop, peak - end);
            var loss = .10 * Math.max(1, seg.elements.length);
            if ([16, 17, 42, 43, 50, 51].indexOf(t.type) >= 0 && head > (t.type >= 50 ? 5:12))fastFlat++;
            if (t.type === 0 && head > 8)fastStraight++;
            if (t.lift){
                if (head + start - end - loss > 3)wastedLift++;
                head = 2.5;
                continue;
            }
            if (inv){
                invs++;
                var margin = head - (crest - start) - loss;
                minimum = Math.min(minimum, margin);
                var inline = engines.nativeCapabilities.nativePieceGroups(t.type).indexOf('heartlineRoll') >= 0;
                if (head < (inline ? 4:10) || margin < (inline ? 1.5:3) || !inline && firstDrop < 22){
                    reason = 'insufficient inversion entry/crest energy';
                    break;
                }
                head -= .8;
            }
            head += start - end - loss;
            maxHead=Math.max(maxHead,head);
            if (t.type !== 1 && head < .15){
                reason = 'estimated train stalls before station';
                break;
            }
            if (t.type === 1)head = Math.max(head, 2.5);
        }
        return {ok:!reason, reason:reason, drop:maxDrop, firstDrop:firstDrop, inversions:invs, margin:minimum === Infinity ? null:minimum, maxSpeedKmh:Math.sqrt(2*9.81*Math.max(0,maxHead))*3.6, fastFlat:fastFlat, wastedLift:wastedLift, fastStraight:fastStraight};
    }

    function optimizeLifts(d){
        if (!d || d.openTrack || d.library || !d.steps)return d;
        var steps = d.steps, groups = [], start = - 1;
        for (var i = 0; i <= steps.length; i++){
            if (i < steps.length && steps[i].lift){
                if (start < 0)start = i;
            }else if (start >= 0){
                groups.push([start, i]);
                start = - 1;
            }
        }
        if (groups.length < 2)return d;
        var changed = steps.slice(), count = 0;
        for (var j = 1; j < groups.length; j++){
            var g = groups[j], trial = changed.slice();
            for (var k = g[0]; k < g[1]; k++)trial[k] = Object.assign({}, trial[k], {lift:false});
            var ph = coasterPhysics({steps:trial});
            if (ph.ok){
                changed = trial;
                count++;
            }
        }
        if (!count)return d;
        var o = Object.assign({}, d, {steps:changed, features:(d.features || []).concat(['removed ' + count + ' redundant lift groups']), signature:d.signature + '-energy-' + changed.map(function(t){
                return t.lift ? '1':'0';
            }).join('').replace(/0{8}/g, 'z')});
        delete o.metrics;
        delete o.physics;
        return o;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        coasterPhysics: coasterPhysics,
        optimizeLifts: optimizeLifts
    });
}
