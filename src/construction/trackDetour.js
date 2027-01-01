/*
 * Autonomous Park AI v0.22.0 – construction/trackDetour
 * Owns track detour responsibilities.
 * Explicit dependencies: buildVolume, coordinates, courseQuality, layoutOriginality, physics, trackGeometry, trackKnowledge, trackMacros, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createTrackDetourMotor(engines, registerInitializer) {
    "use strict";

    // Search a replacement for the unbuilt route only. Native placement and circuit verification still decide success.
    function alternateTrackRoute(site, z, kind, at, avoid, minJoin, wide){
        var design = site.design, old = design.steps, start = old[at];
        if (!start || start.type === 1 || at < design.station || design.openTrack)return null;
        var first = engines.trackGeometry.descriptor(start.type);
        if (!first || first.beginBank || first.beginSlope)return null;
        var usedTypes = {};
        old.forEach(function(t){
            usedTypes[t.type] = true;
        });
        var macros = kind.advanced ? engines.trackMacros.freeMacros(engines.trackGeometry.trackProfile(kind.type)):[];
        macros = macros.concat([engines.trackGeometry.macro([0], [], 'straight', 0), engines.trackGeometry.macro([50], [], 'left', 0), engines.trackGeometry.macro([51], [], 'right', 0), engines.trackMacros.hillMacro(1), engines.trackMacros.hillMacro(2), engines.trackMacros.hillMacro(3)]).filter(function(m){
            return m.seq.every(function(t){
                return engines.trackGeometry.descriptor(t) && (kind.advanced || usedTypes[t] || ((t === 50 || t === 51) && (usedTypes[50] || usedTypes[51])) || ((t === 42 || t === 43) && (usedTypes[42] || usedTypes[43])));
            });
        });
        var portals = site.paths.map(function(t){
            return t.p;
        }).concat([site.en, site.ex, site.anchor].filter(function(p){
            return !!p;
        }));
        var goals = [];
        for (var i = Math.max(at + 1, minJoin || 0); i <= Math.min(old.length, at + (wide ? old.length:16)); i++){
            var t = old[i % old.length], d = engines.trackGeometry.descriptor(t.type);
            if (!d || d.beginBank || d.beginSlope)continue;
            goals.push({i:i, x:t.x, y:t.y, d:t.dir, h:t.z + d.beginZ});
        }
        if (!goals.length)return null;
        if (wide && kind.advanced){
            macros = macros.concat([engines.trackGeometry.macro(Array(9).fill(0), [], 'long straight', 0), engines.trackGeometry.macro(Array(15).fill(0), [], 'long straight', 0), engines.trackMacros.hillMacro(4), engines.trackMacros.hillMacro(6), engines.trackMacros.airtimeMacro(3), engines.trackMacros.airtimeMacro(5)].filter(function(m){
                return m.seq.every(function(t){
                    return !!engines.trackGeometry.descriptor(t);
                });
            }));
        }
        if (wide && kind.advanced){
            [2, 4, 7].forEach(function(h){
                var up = [6].concat(Array(h).fill(4), [9]), down = [12].concat(Array(h).fill(10), [15]);
                [engines.trackGeometry.macro(up, [], 'momentum climb ' + h, 5), engines.trackGeometry.macro(up, up.map(function(_, i){
                    return i;
                }), 'lift climb ' + h, 3), engines.trackGeometry.macro(down, [], 'descent ' + h, 6)].forEach(function(m){
                    if (m.seq.every(function(t){
                        return !!engines.trackGeometry.descriptor(t);
                    }))macros.push(m);
                });
            });
        }
        var init = {x:start.x, y:start.y, d:start.dir, h:start.z + first.beginZ, used:{}, steps:[], foot:[], names:[], value:0, energy:40, floor:wide && kind.advanced ? Math.min(0, Math.max( - 256, 16 - z)):0};
        function partOK(f){
            var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir));
            return engines.buildVolume.trackPartFree(p, z + f.z,undefined,kind) && !portals.some(function(q){
                return engines.coordinates.same(q, p) && f.z < 48 && f.z + 48 > 0;
            }) && !avoid.some(function(a){
                return engines.coordinates.same(a.p, p) && Math.abs(a.z - (z + f.z)) < 48;
            });
        }
        function distance(n, g){
            return Math.abs(n.x - g.x) + Math.abs(n.y - g.y) + Math.abs(n.h - g.h) / 8 + (n.d === g.d ? 0:3);
        }
        function join(n, g){
            if (distance(n, g) !== 0 || !n.steps.length)return null;
            // Avoid an overlap with the unbuilt suffix as well as with already placed native track.
            for (var k = g.i; k < old.length; k++)for (var j = 0; j < old[k].parts.length; j++){
                var f = old[k].parts[j];
                if ((n.used[engines.coordinates.key(f)] || []).some(function(h){
                    return Math.abs(h - f.z) < 48;
                }) || wide && !partOK(f))return null;
            }
            var all = old.slice(0, at).concat(n.steps, old.slice(g.i));
            if (all.length > 210)return null;
            if (kind.cat === 'rollercoaster' && kind.advanced && (!engines.physics.coasterPhysics({steps:all}).ok || kind.type === 44 && engines.trackGeometry.trackCharacter(engines.trackGeometry.trackProfile(44), all).steep < 64))return null;
            var out = JSON.parse(JSON.stringify(design)), foot = {}, list = [];
            out.steps = all;
            all.forEach(function(t){
                t.parts.forEach(function(f){
                    var k = engines.coordinates.key(f), v = foot[k];
                    if (!v){
                        v = foot[k] = {x:f.x, y:f.y, z:f.z, ds:[]};
                        list.push(v);
                    }
                    v.z = Math.min(v.z, f.z);
                    if (t.type === 1 && f.z === 0)v.ds = [(t.dir + 1) % 4, (t.dir + 3) % 4];
                });
            });
            out.foot = list;
            out.height = Math.max.apply(null, list.map(function(f){
                return f.z;
            }));
            out.inversions = all.filter(function(t){
                return engines.trackGeometry.inversionPiece(t.type);
            }).length;
            out.banked = all.filter(function(t){
                return [22, 23, 44, 45].indexOf(t.type) >= 0;
            }).length;
            out.signature = engines.layoutOriginality.trackSignature(kind.type, all);
            if (out.library){
                out.libraryName = out.libraryName + ' (adapted)';
                out.adapted = true;
            }
            out.decor = [];
            delete out.metrics;
            delete out.physics;
            if (kind.advanced)out.physics = engines.physics.coasterPhysics(out);
            return out;
        }
        var rw = engines.workScheduler.workCell("reroute:" + at + ":" + minJoin + ":" + !!wide), frontier = rw.frontier || (rw.frontier = [init]), visits = rw.visits || 0, best = rw.best || null, bestScore = rw.bestScore === undefined ? - Infinity:rw.bestScore;
        for (var depth = rw.depth || 0; depth < (wide ? 12:6) && frontier.length; depth++){
            rw.depth = depth;
            var candidates = rw.candidates || (rw.candidates = []), seen = rw.seen || (rw.seen = {});
            for (var a = rw.a || 0; a < frontier.length; a++){
                for (var b = rw.b || 0; b < macros.length; b++){
                    rw.a = a;
                    rw.b = b;
                    engines.workScheduler.workCheck();
                    rw.b = b + 1;
                    rw.visits = ++visits;
                    if (visits > (wide ? 6500:2200))return best;
                    var cur = frontier[a], n = engines.trackGeometry.nextTrack(cur, macros[b]);
                    if (!n || n.steps.length > (wide ? 90:32) || !n.foot.slice(cur.foot.length).every(partOK))continue;
                    for (var g = 0; g < goals.length; g++){
                        var result = join(n, goals[g]);
                        if (result){
                            if (!wide)return result;
                            var mm = engines.courseQuality.designMetrics(result), rank = mm.complexity * 2 + engines.trackKnowledge.characterScore(engines.trackGeometry.trackProfile(kind.type), mm, result.steps) - n.steps.length * .35 - (result.physics ? result.physics.fastFlat * 8:0);
                            if (rank > bestScore){
                                rw.bestScore = bestScore = rank;
                                rw.best = best = result;
                            }
                        }
                    }
                    var score = Math.min.apply(null, goals.map(function(g){
                        return distance(n, g);
                    })) + n.steps.length * .12 - (wide ? Math.min(12, n.value) * .12:0), keyN = n.x + ',' + n.y + ':' + n.d + ':' + n.h + ':' + n.steps.slice( - 2).map(function(t){
                        return t.type;
                    }).join(',');
                    if (seen[keyN] !== undefined && seen[keyN] <= score)continue;
                    seen[keyN] = score;
                    candidates.push({n:n, score:score});
                }
                rw.a = a + 1;
                rw.b = 0;
            }
            candidates.sort(function(a, b){
                return a.score - b.score;
            });
            rw.frontier = frontier = candidates.slice(0, wide ? 24:18).map(function(c){
                return c.n;
            });
            rw.candidates = [];
            rw.seen = {};
            rw.a = rw.b = 0;
            rw.depth = depth + 1;
            if (best && depth >= 4)return best;
        }
        return best;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        alternateTrackRoute: alternateTrackRoute
    });
}
