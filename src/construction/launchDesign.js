/*
 * Autonomous Park AI v0.22.0 – construction/launchDesign
 * Owns launch design responsibilities.
 * Explicit dependencies: constructionCosts, coordinates, courseQuality, layoutOriginality, nativeCapabilities, parkState, physics, trackGeometry
 * Private variables and functions remain in this motor closure.
 */
function createLaunchDesignMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var LAUNCH_MODE;
    var PASSTHROUGH_MODE;
    var REVERSE_MODE;
    var launchCache;

    function launchEligible(kind){
        var c = engines.nativeCapabilities.nativeCapability(kind.type);
        return !!(kind.cat === 'rollercoaster' && c && c.launch.length);
    }

    function launchModes(kind){
        if (!launchEligible(kind))return [];
        return [35, 3, 2, 23].filter(function(m){
            return engines.nativeCapabilities.nativeCapability(kind.type).launch.indexOf(m) >= 0;
        });
    }

    function modeName(m){
        return m === 4 ? 'shuttle':m === 5 ? 'boat hire':m === 8 ? 'station to station':m === 23 ? 'LIM launch':m === 36 ? 'block-sectioned launch':m === 0 ? 'normal':m === 12 ? 'race':m === 34 ? 'block-sectioned circuit':m === 1 ? 'continuous circuit':m === REVERSE_MODE ? 'reverse incline shuttle':m === PASSTHROUGH_MODE ? 'powered launch passthrough':'powered launch';
    }

    function launchNode(x, h, slope){
        return {x:x, y:0, d:0, h:h, used:{}, steps:[], foot:[], names:[], value:0, energy:500, slope:slope || 0};
    }

    function launchEnd(n, height, vertical){
        // End on an ascending piece, not an arbitrary down transition or a long shallow crest.
        var seq = vertical ? [6, 7, 128].concat(Array(height).fill(126)):[6, 7].concat(Array(height).fill(5));
        var m = engines.trackGeometry.macro(seq, [], vertical ? 'vertical rollback spike':'steep rollback spike', 15);
        m.openEnd = true;
        return engines.trackGeometry.nextTrack(n, m);
    }

    function rearLift(front, mode, seed, requiredHeight){
        // Generate a downhill sequence in forward running direction, then translate its end to station start.
        // Reverse-incline uses native downhill chain flags (no cheat); passthrough rear has no chain.
        var count = 2 + seed % 3, chain = mode === REVERSE_MODE, seq, n, m;
        // Stronger looped pass-through launches need more rear braking
        // height than the old eight search steps allowed. Generate a
        // bounded range, then use normal native support and site checks.
        for (var i = 0; i < 16; i++){
            count = 2 + seed % 3 + i;
            seq = Array(count).fill(11).concat([14, 15, 0, 0]);
            var rise = 0, ok = true;
            seq.forEach(function(t){
                var d = engines.trackGeometry.descriptor(t);
                if (!d)ok = false; else rise += d.beginZ - d.endZ;
            });
            if (!ok)break;
            if (rise < requiredHeight)continue;
            var d = engines.trackGeometry.descriptor(seq[0]);
            m = engines.trackGeometry.macro(seq, chain ? seq.slice(0, - 2).map(function(_, j){
                return j;
            }):[] , chain ? 'rear reverse chain lift':'rear rollback spike', 15);
            m.reverseLift = chain;
            n = engines.trackGeometry.nextTrack(launchNode(0, rise, d.beginSlope), m);
            if (n && n.h === 0 && n.d === 0)break;
            n = null;
        }
        if (!n || n.h !== 0)return null;
        var dx = - n.x, dy = - n.y;
        function shift(f){
            return {x:f.x + dx, y:f.y + dy, z:f.z, ds:(f.ds || []).slice()};
        }
        var steps = n.steps.map(function(t){
            var f = shift(t);
            return {x:f.x, y:f.y, z:t.z, dir:t.dir, type:t.type, lift:t.lift, parts:t.parts.map(shift)};
        }), foot = n.foot.map(shift);
        if (foot.some(function(f){
            return (front.used[engines.coordinates.key(f)] || []).some(function(z){
                return Math.abs(z - f.z) < 48;
            });
        }))return null;
        return {steps:steps, foot:foot, height:Math.max(rise, Math.max.apply(null, foot.map(function(f){
                return f.z;
            }))), name:m.name};
    }

    function reverseFreefallDesign(kind, station, seed, mode){
        if (mode !== 23 && mode !== 35)return null;
        var n = engines.trackGeometry.nextTrack(launchNode(0, 0, 0), engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
        if (!n)return null;
        var run = engines.trackGeometry.macro(Array(6 + seed * 3).fill(0), [], 'accelerating run', 0);
        n = engines.trackGeometry.nextTrack(n, run);
        if (!n)return null;
        var extra = engines.incidentRecovery.heightBias(kind.type,mode), tower = engines.trackGeometry.macro([124].concat(Array(1 + seed % 3 + extra).fill(125)), [], 'vertical rollback', 20);
        tower.openEnd = true;
        if (!engines.nativeCapabilities.nativeMacroAllowed(kind, tower))return null;
        n = engines.trackGeometry.nextTrack(n, tower);
        if (!n)return null;
        return {signature:engines.layoutOriginality.trackSignature(kind.type, n.steps) + '-native-rollback-' + mode, steps:n.steps, foot:n.foot, decor:[], a:0, b:0, station:station, form:1, hill:4 + seed, height:n.h, wide:false, special:1, inversions:0, banked:0, free:true, openTrack:true, operatingMode:mode, launchSpeed:Math.max(14, Math.floor(Math.sqrt(2 * 9.81 * ((n.h - extra * Math.max(0,engines.trackGeometry.descriptor(125).endZ-engines.trackGeometry.descriptor(125).beginZ)) * .09375 - 5)) / (2.25 * 0.44704))), features:n.names, searchStates:1};
    }

    function heartlineAlternatives(kind, budget){
        var cap = engines.nativeCapabilities.nativeCapability(kind.type);
        if (!cap || !cap.heartline || !state.selfReview || state.trackSource === 1)return [];
        var results = [];
        for (var seed = 0; seed < 6; seed++){
            var station = 2 + (seed % 2), h = 5 + Math.floor(seed / 2), approach = 8 + seed % 3, flat = 1 + seed % 2,
            n = {x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0, floor: - 32, clearance:24};
            function go(m){
                if (n)n = engines.nativeCapabilities.nativeMacroAllowed(kind, m) ? engines.trackGeometry.nextTrack(n, m):null;
            }
            go(engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
            go(engines.trackGeometry.macro(Array(approach).fill(0), [], 'approach', 0));
            var lift = [6].concat(Array(h).fill(4), [9]);
            go(engines.trackGeometry.macro(lift, lift.map(function(_, i){
                return i;
            }), 'heartline lift', 8));
            go(engines.trackGeometry.macro(Array(flat).fill(0), [], 'crest', 0));
            go(engines.trackGeometry.macro([198], [], 'upper to lower transfer', 12));
            go(engines.trackGeometry.macro(Array(flat).fill(0), [], 'lower crest', 0));
            go(engines.trackGeometry.macro([12].concat(Array(h).fill(10), [15]), [], 'parallel descent', 10));
            go(engines.trackGeometry.macro([seed % 2 ? 199:200], [], 'heartline roll', 18));
            if (!n || n.d !== 2 || n.h !== - 32 || n.x > 1)continue;
            if (n.x < 1)go(engines.trackGeometry.macro(Array(1 - n.x).fill(0), [], 'return approach', 0));
            go(engines.trackGeometry.macro([197], [], 'lower to upper transfer', 12));
            if (!n || n.x || n.y || n.h || n.d || n.bank || n.slope)continue;
            var d = {signature:engines.layoutOriginality.trackSignature(kind.type, n.steps), steps:n.steps, foot:n.foot, decor:[], a:0, b:0, station:station, form:1, hill:h, height:Math.max.apply(null, n.foot.map(function(f){
                    return f.z;
                })), wide:false, special:1, inversions:1, banked:0, free:true, heartline:true, features:n.names, searchStates:1};
            d.physics = engines.physics.coasterPhysics(d);
            if (d.physics.ok && engines.nativeCapabilities.nativeDesignAllowed(kind, d) && engines.constructionCosts.estimate(kind, d) <= budget)results.push(d);
        }
        return results;
    }

    function launchDesign(kind, station, seed, mode){
        mode = mode === undefined ? LAUNCH_MODE:mode;
        if (!state.selfReview || launchModes(kind).indexOf(mode) < 0 || typeof context.getTrackSegment !== 'function')return null;
        var capability = engines.nativeCapabilities.nativeCapability(kind.type);
        if (capability.groups.reverseFreefall)return reverseFreefallDesign(kind, station, seed, mode);
        var n = engines.trackGeometry.nextTrack(launchNode(0, 0, 0), engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
        if (!n)return null;
        n = engines.trackGeometry.nextTrack(n, engines.trackGeometry.macro(Array(seed>=4?3+seed%2:5+seed%4).fill(0), [], 'launch run', 0));
        if (!n)return null;
        if (seed % 4 === 2 && [18, 44, 20].every(function(t){
            return engines.nativeCapabilities.nativePieceAllowed(kind, t, false);
        })){
            var bend = engines.trackGeometry.nextTrack(n, engines.trackGeometry.macro([18, 44, 20], [], 'banked launch turn', 4));
            if (bend)n = bend;
        }
        var launchSpeed = 14 + seed % 4, h = 3 + seed % 3, looped = false;
        if (kind.type === 90){
            var head0 = engines.trackGeometry.nextTrack(n, engines.trackGeometry.macro([6, 40, 15], [], "LIM launch loop", 20));
            if (head0){
                n = head0;
                launchSpeed = 23;
                h = 6;
                looped = true;
            }
            if (seed % 2){
                var twist = engines.trackGeometry.nextTrack(n, engines.trackGeometry.macro([58, 61], [], "LIM launch twists", 24));
                if (twist){
                    n = twist;
                    launchSpeed = 25;
                    h = 7;
                    looped = true;
                }
            }
        }
        // Try structurally different powered-launch layouts, not just another
        // number of straight pieces and a taller spike. Geometry and native
        // capability checks are required for every macro.
        if(kind.type!==90){
            var count=seed%3===1?2:1, added=0, learned=engines.launchQuality.profile(kind.type,mode);
            if(seed!==4||!engines.nativeCapabilities.nativeMacroAllowed(kind,engines.trackGeometry.macro([58,61],[],'cork pair',0))){
                for(var j=0;j<count;j++){
                    var loopMacro=engines.trackGeometry.macro([6,(seed+j)%2?81-learned.loop:learned.loop,15],[],'launch loop '+(j+1),18);
                    var trial=engines.nativeCapabilities.nativeMacroAllowed(kind,loopMacro)&&engines.trackGeometry.nextTrack(n,loopMacro);
                    if(!trial){
                        loopMacro=engines.trackGeometry.macro([6,(seed+j)%2?learned.loop:81-learned.loop,15],[],'alternate launch loop',18);
                        trial=engines.nativeCapabilities.nativeMacroAllowed(kind,loopMacro)&&engines.trackGeometry.nextTrack(n,loopMacro);
                    }
                    if(!trial)break;
                    n=trial;added++;
                    if(j+1<count){
                        var connect=engines.trackGeometry.nextTrack(n,engines.trackGeometry.macro([0,0],[],'loop separation',0));
                        if(!connect)break;n=connect;
                    }
                }
                if(added){looped=true;launchSpeed=added>1?27:learned.speed;h=added>1?9:8;}
            }
            if(seed===4||!looped){
                var cm=engines.trackGeometry.macro([58,61],[],'launch corkscrew pair',20);
                var cork=engines.nativeCapabilities.nativeMacroAllowed(kind,cm)&&engines.trackGeometry.nextTrack(n,cm);
                if(cork){n=cork;launchSpeed=25;h=8;looped=true;}
            }
        }
        // A banked turn after an inversion is a separate alternative; avoid
        // building unsupported rising pieces just to satisfy an inversion count.
        if(seed%3===2&&looped){
            var turn=engines.trackGeometry.macro([18,44,20],[],'banked turn to ascent',10);
            var curve=engines.nativeCapabilities.nativeMacroAllowed(kind,turn)&&engines.trackGeometry.nextTrack(n,turn);
            if(curve)n=curve;
        }
        h += engines.incidentRecovery.heightBias(kind.type,mode);
        var end = seed % 4 === 1 && capability.vertical ? launchEnd(n, h, true):null;
        if (!end)end = launchEnd(n, h, false);
        if (!end)return null;
        // Conservative equivalent-height estimate; actual vehicle speed and complete return still require native test.
        var head = Math.pow(launchSpeed * 2.25 * 0.44704, 2) / (2 * 9.81), frontRise = end.h * .09375;
        while (frontRise < head + 8 && h < 16){
            h++;
            end = launchEnd(n, h, false);
            if (!end)return null;
            frontRise = end.h * .09375;
        }
        if (frontRise < head + 8)return null;
        var beforeEnd = n;
        n = end;
        var rear = null, frontCount = n.steps.length;
        if (mode !== LAUNCH_MODE){
            rear = rearLift(n, mode, seed, mode === REVERSE_MODE ? (looped ? 320:192):Math.ceil((head + 8) / .09375));
            if (!rear)return null;
            if (mode === REVERSE_MODE){
                while (n.h < rear.height + 80 && h < 12){
                    h++;
                    n = launchEnd(beforeEnd, h, false);
                    if (!n)return null;
                }
                if (n.h < rear.height + 80)return null;
                frontCount = n.steps.length;
            }
        }
        // Check energy at inversion crests in both directions; launch setting and potential energy are estimates.
        var entryHead = mode === REVERSE_MODE ? rear.height * .09375:head, loss = .15 * beforeEnd.steps.length;
        if (beforeEnd.steps.some(function(t){
            if (!engines.trackGeometry.inversionPiece(t.type))return false;
            var seg = engines.trackGeometry.descriptor(t.type), crest = Math.max(t.z + seg.beginZ, t.z + seg.endZ);
            t.parts.forEach(function(f){
                crest = Math.max(crest, f.z);
            });
            return entryHead - crest * .09375 - loss * 2 < 5;
        }))return null;
        var steps = n.steps.concat(rear ? rear.steps:[]), foot = n.foot.concat(rear ? rear.foot:[]).map(function(f){
            return {x:f.x, y:f.y, z:f.z, ds:f.ds.slice()};
        });
        return {signature:engines.layoutOriginality.trackSignature(kind.type, steps) + '-launch-' + mode, steps:steps, foot:foot, decor:[], a:0, b:0, station:station, form:1, hill:h, height:Math.max(n.h, rear ? rear.height:0), wide:true, special:0, inversions:steps.filter(function(t){
                return engines.trackGeometry.inversionPiece(t.type);
            }).length, banked:steps.filter(function(t){
                return t.type === 44 || t.type === 45;
            }).length, free:true, features:n.names.concat(rear ? [rear.name]:[]), openTrack:true, operatingMode:mode, launchSpeed:launchSpeed, frontCount:frontCount};
    }

    function launchAlternatives(kind, station){
        if (!state.selfReview || state.trackSource === 1)return [];
        var k = kind.type + ':' + station + ':' + engines.globalMemory.revision + ':' + state.useTelemetry + ':' + launchModes(kind).map(function(m){return engines.incidentRecovery.heightBias(kind.type,m);}).join(',');
        if (launchCache[k])return ranked(kind,launchCache[k]);
        var out = [];
        launchModes(kind).forEach(function(mode){
            for (var i = 0; i < 6; i++){
                var d = launchDesign(kind, station, i, mode);
                if (d && engines.nativeCapabilities.nativeDesignAllowed(kind, d))out.push(d);
            }
        });
        if(Object.keys(launchCache).length>96)launchCache={};
        launchCache[k]=out;return ranked(kind,out);
    }

    function ranked(kind,rows){
        return rows.map(function(d){return {design:d,q:engines.launchQuality.evaluate(kind,d)};})
            .filter(function(v){return !v.q.reject;}).sort(function(a,b){return b.q.score-a.q.score;}).map(function(v){return v.design;});
    }

    registerInitializer(450, function () {
        LAUNCH_MODE = 35;
    });

    registerInitializer(451, function () {
        PASSTHROUGH_MODE = 3;
    });

    registerInitializer(452, function () {
        REVERSE_MODE = 2;
    });

    registerInitializer(462, function () {
        launchCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        heartlineAlternatives: heartlineAlternatives,
        get LAUNCH_MODE() { return LAUNCH_MODE; },
        launchAlternatives: launchAlternatives,
        launchEligible: launchEligible,
        launchModes: launchModes,
        modeName: modeName,
        get REVERSE_MODE() { return REVERSE_MODE; }
    });
}
