/*
 * Autonomous Park AI v0.22.0 – construction/proceduralDesign
 * Owns procedural design responsibilities.
 * Explicit dependencies: config, coordinates, courseQuality, designExperience, layoutOriginality, nativeCapabilities, parkState, physics, scenario, trackGeometry, trackKnowledge, trackMacros
 * Private variables and functions remain in this motor closure.
 */
function createProceduralDesignMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function createDesignJob(kind, seed, stationOverride){
        var pr = engines.trackGeometry.trackProfile(kind.type), p = state.profile, station = stationOverride || (pr.large ? 4 + seed % 2:3 + (seed % 4 === 3 ? 1:0)), initial = {x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0};
        var dynamic = kind.cat === 'rollercoaster', cap = dynamic ? engines.nativeCapabilities.nativeCapability(kind.type):null, pair = dynamic ? engines.nativeCapabilities.nativeTurns(kind, false):[42, 43];
        if (dynamic && (!cap || !cap.circuit || !pair))return null;
        function safeNext(n, m){
            return m && (!dynamic || engines.nativeCapabilities.nativeMacroAllowed(kind, m)) ? engines.trackGeometry.nextTrack(n, m):null;
        }
        var n = safeNext(initial, engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
        if (!n)return null;
        // Different profiles start with different lift lengths and different exit orientation.
        var h = pr.type === 68 ? 6 + seed % 5:pr.type === 51 ? 5 + seed % 4:pr.type === 19 ? 5 + seed % 4:pr.type === 15 ? 4 + seed % 4:pr.type === 52 ? 3 + seed % 4:pr.type === 17 ? 2 + seed % 3:1 + seed % 3;
        if (p === 2 && kind.cat === 'rollercoaster'){
            var range = engines.trackGeometry.coasterHeightRange(kind.type);
            h = engines.coasterEngineering.liftTarget(kind,range[0] + seed % (range[1] - range[0] + 1),seed);
        }else if (p === 1 && pr.inversions)h = 14 + seed % 3;
        var goal = state.designGoals[kind.type];
        if (goal && goal.direction === 'higher' && (p === 2 || goal.severe))h = Math.max(h, Math.min(p === 2 ? 28:10, goal.hill + 2 + seed % 3));
        var feedback = state.physicsFeedback[kind.type] || {};
        if (feedback.stalls)h = Math.min(p === 2 ? 28:10, h + Math.min(5, feedback.stalls * 2));
        n = safeNext(n, engines.trackGeometry.macro(Array(1 + seed % 3).fill(0), [], 'station approach', 0));
        if (!n)return null;
        if (p > 0 && seed % 3 === 2){
            var pre = safeNext(n, engines.trackGeometry.macro([pair[seed % 2 ? 0:1]], [], 'pre-lift turn', 2));
            if (pre)n = pre;
        }
        var firstHill = pr.vertical ? engines.trackMacros.verticalHill(h):null;
        if (!firstHill && p === 2 && (cap ? cap.steep:[3, 15, 19, 44, 51, 52, 68, 91, 92].indexOf(pr.type) >= 0))firstHill = engines.trackMacros.steepHill(h);
        n = firstHill && safeNext(n, firstHill) || safeNext(n, engines.trackMacros.hillMacro(h));
        if (!n)return null;
        var ms = engines.trackMacros.freeMacros(pr);
        if (dynamic){
            ms[2] = engines.trackGeometry.macro([pair[0]], [], 'left', 1);
            ms[3] = engines.trackGeometry.macro([pair[1]], [], 'right', 1);
            ms = ms.filter(function(m){
                return engines.nativeCapabilities.nativeMacroAllowed(kind, m);
            });
        }
        var banked = ms.filter(function(m){
            return m.name.indexOf('banked') >= 0;
        }), invs = ms.filter(function(m){
            return /loop|corkscrew/.test(m.name);
        });
        // Generate a seed-dependent prefix; prefer an inversion directly after the drop.
        if (pr.type === 19 && seed % 3 !== 1){
            var corks = ms.filter(function(m){
                return m.name.indexOf('corkscrew pair') === 0;
            });
            var first = corks.length && safeNext(n, corks[seed % corks.length]);
            if (first)n = first;
        }else if (pr.inversions && !pr.vertical && invs.length && seed % 3 !== 0){
            var q = safeNext(n, invs[seed % invs.length]);
            if (q)n = q;
        }
        var turn = banked.length ? banked[pr.large ? 2 + seed % 2:seed % 2]:ms[2 + seed % 2], q = safeNext(n, turn) || safeNext(n, ms[2 + seed % 2]);
        if (!q)return null;
        n = q;
        // Explore branches rather than just four sides; retain bounded diverse states.
        var frontier = [n], maxDepth = p === 2 ? 30:pr.large ? 24:20, width = p === 2 ? 16:8, best = null, bestRank = - Infinity, visits = 0;
        var targetDepth = p === 2 ? (state.trackCreativity ? 18:15):p === 1 ? 8:5;
        function keep(v){
            if (!v || v.steps.length < 20 || v.steps.length > 195)return;
            // Character and predicted physics are ranking signals, not acceptance gates.
            if (kind.cat === 'rollercoaster' && (p === 2 || v.steps.some(function(t){
                return engines.trackGeometry.inversionPiece(t.type);
            } ))){
                var ph = engines.physics.coasterPhysics({steps:v.steps});
                // Keep completed geometry; estimated energy is scored below.
            }
            var candidatePreview = {steps:v.steps, inversions:v.steps.filter(function(t){
                    return engines.trackGeometry.inversionPiece(t.type);
                }).length}, m = engines.courseQuality.designMetrics(candidatePreview);
            candidatePreview.metrics = m;
            var cq = engines.courseQuality.coasterCourseQuality(kind, candidatePreview);

            var score = cq.score * 1.6 + v.value * .55 + m.complexity * (p === 2 ? 3:p === 1 ? 1.6:.6) + m.switches * 2 - (m.oval && p === 2 ? 70:0) - Math.max(0, m.longest - (pr.large || pr.airtime ? 36:pr.mouse ? 6:20)) * (p === 2 ? 1:.2) + (p === 2 ? engines.trackKnowledge.characterScore(pr, m, v.steps):0);
            if(ph&&!ph.ok)score-=50;
            score += engines.trackCreativity.score(kind,candidatePreview,m)+engines.coasterEngineering.estimate(kind,candidatePreview).score;
            if (score > bestRank){
                if (state.globalLearning || (state.designArchive[kind.type] || []).length || state.seenLayouts[kind.type] || state.rejectedLayouts[kind.type]){
                    var candidate = {signature:engines.layoutOriginality.trackSignature(kind.type, v.steps), steps:v.steps, metrics:m};
                    var match = engines.layoutOriginality.compareLayouts(kind.type, candidate, engines.layoutOriginality.layoutMetrics(candidate));
                    if (match.exact || match.globalRejected || kind.cat!=='rollercoaster'&&(p===2&&match.near||engines.designExperience.designStats(kind.type,candidate).fail>0))return;
                    score -= (match.failedFamily?24:0)+(match.near?18:0);
                    if(score<=bestRank)return;
                }
                bestRank = score;
                best = v;
            }
        }
        function rank(v, depth){
            var distance = Math.abs(v.x) + Math.abs(v.y), dirPenalty = v.d === 0 ? 0:v.d === 2 ? 5:3;
            var diversity = v.names.filter(function(x, i, a){
                return a.indexOf(x) === i;
            }).length;
            var target = v.x > 0 ? Math.abs(v.y) + Math.abs(v.x):Math.abs(v.y) + Math.abs(v.x - 4);
            var dirCost = v.x < 0 ? (v.d === 2 ? 0:v.d === 0 ? 8:3):v.d === 0 ? 0:4;
            var hands = 0, last = 0;
            for (var k = 1; k < v.steps.length; k++){
                var dd = (v.steps[k].dir - v.steps[k - 1].dir + 4) % 4;
                if (dd === 1 || dd === 3){
                    if (last && last !== dd)hands++;
                    last = dd;
                }
            }
            return - target * (p === 2 && depth < 10 ? .45:1) - dirCost + Math.min(v.value, p === 2 ? 150:35) * (p === 2 ? .20:.04) + diversity * (p === 2 ? 1.8:.15) + hands * (p === 2 ? 3:1) + engines.trackGeometry.trackCharacter(pr, v.steps).score * .35;
        }
        function line(v, len){
            if (len < 0 || len > 65 || len % 1)return null;
            if (!len)return v;
            // Same XY/Z/direction as the flat return; use a gravity hill only if it fits and has enough energy.
            if (kind.cat === 'rollercoaster' && len >= 9 && v.energy > 24){
                for (var hh = Math.min(3, Math.floor((len - 4) / 2)); hh >= 1; hh--){
                    var am = engines.trackMacros.airtimeMacro(hh), remain = len - am.seq.length;
                    if (remain < 2)continue;
                    var trial = safeNext(v, engines.trackGeometry.macro(am.seq.concat(Array(remain).fill(0)), [], 'airtime return ' + hh, 8));
                    if (trial && trial.x === v.x + engines.config.DIRS[v.d][0] * len && trial.y === v.y + engines.config.DIRS[v.d][1] * len && trial.h === v.h && trial.d === v.d)return trial;
                }
            }
            return safeNext(v, engines.trackGeometry.macro(Array(len).fill(0), [], 'straight run ' + len, 0));
        }
        function finishLine(v){
            return v && v.d === 0 && v.y === 0 && v.x >= 0 && v.h === 0 ? line(v, v.x):null;
        }
        // Construct a return to the station using the current heading and coordinate equations.
        // This is a closure heuristic, not a preselected circuit: the search can reach it from arbitrary prefixes.
        function closeSimple(v){
            var direct = finishLine(v);
            if (direct)return direct;
            if (v.h !== 0)return null;
            // Two-turn lateral return from either eastbound or westbound heading.
            if (v.d === 0 || v.d === 2){
                for (var hand2 = 0; hand2 < 2; hand2++){
                    var t1 = ms[2 + hand2], t2 = ms[2 + (v.d === 2 ? hand2:1 - hand2)];
                    for (var lead2 = 0; lead2 <= 6; lead2 += 3){
                        var a2 = line(v, lead2);
                        if (!a2)continue;
                        a2 = safeNext(a2, t1);
                        if (!a2)continue;
                        var probe2 = safeNext({x:0, y:0, d:a2.d, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:a2.energy}, t2);
                        if (!probe2 || probe2.d !== 0)continue;
                        var len2 = - (a2.y + probe2.y) / engines.config.DIRS[a2.d][1];
                        var b2 = line(a2, len2);
                        if (b2){
                            var done2 = finishLine(safeNext(b2, t2));
                            if (done2)return done2;
                        }
                    }
                }
                return null;
            }
            var hand = v.d === 3 ? 1:0;
            if (v.d !== 1 && v.d !== 3)return null;
            var tr = banked.length ? banked[hand === 0 ? 0:1]:ms[hand === 0 ? 2:3], plain = ms[hand === 0 ? 2:3];
            // Return east, then towards station latitude, then west. Compute exact lengths using descriptor endpoints.
            for (var variant = 0; variant < 2; variant++){
                var corner = variant === 0 ? tr:plain;
                for (var lead = 0; lead <= 6; lead += 2){
                    var a = line(v, lead);
                    if (!a)continue;
                    a = safeNext(a, corner);
                    if (!a || a.d !== 2)continue;
                    for (var margin = 5; margin <= 9; margin += 4){
                        var b = line(a, margin - a.x);
                        if (!b)continue;
                        b = safeNext(b, corner);
                        if (!b || b.d !== (hand === 0 ? 3:1))continue;
                        // Determine the Y offset of the final turn without mutating the actual route.
                        var probe = safeNext({x:0, y:0, d:b.d, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:b.energy}, corner);
                        if (!probe || probe.d !== 0)continue;
                        var len = hand === 0 ? b.y + probe.y: - b.y - probe.y;
                        var c = line(b, len);
                        if (!c)continue;
                        c = safeNext(c, corner);
                        var done = finishLine(c);
                        if (done && done.steps.length <= 195)return done;
                    }
                }
            }
            return null;
        }
        function close(v){
            var base = closeSimple(v);
            if (p !== 2 || kind.cat !== 'rollercoaster' || !base || v.steps.length > 150 || v.h !== 0)return base;
            // A legal alternate return route is preferred when it improves the complete geometry.
            var alternatives = ms.filter(function(m){
                return /S left|S right|swing|airtime hill|hairpin/.test(m.name);
            });
            if (!alternatives.length)return base;
            var next = safeNext(v, alternatives[(seed + v.steps.length) % alternatives.length]);
            var alt = next && closeSimple(next);
            if (!alt || alt.steps.length > 195)return base;
            var a = engines.courseQuality.designMetrics({steps:alt.steps}), b = engines.courseQuality.designMetrics({steps:base.steps});
            return engines.trackKnowledge.characterScore(pr, a, alt.steps) > engines.trackKnowledge.characterScore(pr, b, base.steps) && engines.physics.coasterPhysics({steps:alt.steps}).ok ? alt:base;
        }
        var depth = 0, i = 0, j = 0, candidates = [], seen = {}, started = false, complete = false, result = null;
        function advance(maxBranches, msBudget){
            var until = Date.now() + msBudget, worked = 0;
            if (complete)return true;
            if (!started){
                started = true;
                keep(close(n));
            }
            while (depth < maxDepth && frontier.length){
                if (i >= frontier.length){
                    if (best && depth >= targetDepth && (p !== 2 || bestRank >= 110))break;
                    candidates.sort(function(a, b){
                        return b.r - a.r;
                    });
                    frontier = candidates.slice(0, width).map(function(c){
                        return c.v;
                    });
                    depth++;
                    i = 0;
                    j = 0;
                    candidates = [];
                    seen = {};
                    continue;
                }
                if (j >= ms.length){
                    i++;
                    j = 0;
                    continue;
                }
                if (worked >= maxBranches || Date.now() >= until)return false;
                var cur = frontier[i], ji = j++, m = ms[(ji + seed + depth) % ms.length];
                worked++;
                if (cur.steps.length + m.seq.length > (p === 2 ? 185:100))continue;
                if (++visits > (p === 2 ? 9000:5000)){
                    depth = maxDepth;
                    break;
                }
                var v = safeNext(cur, m);
                if (!v)continue;
                if (depth < (p === 2 ? 19:10) && ji < (depth < 6 ? 5:3) && i < 6)keep(close(v));
                if (v.x === 0 && v.y === 0 && v.d === 0 && v.h === 0 && v.steps.length >= 20){
                    keep(v);
                    continue;
                }
                if (v.used['0,0'] && v.x === 0 && v.y === 0 && v.h === 0)continue;
                var k = v.x + ',' + v.y + ':' + v.d + ':' + v.h + ':' + v.names[v.names.length - 1], r = rank(v, depth);
                if (seen[k] !== undefined && seen[k] >= r)continue;
                seen[k] = r;
                candidates.push({v:v, r:r});
            }
            complete = true;
            result = finalize();
            return true;
        }
        function finalize(){
            if (!best)return null;
            var byTile = {}, foot = [];
            best.foot.forEach(function(f){
                var k = engines.coordinates.key(f), old = byTile[k];
                if (!old){
                    old = {x:f.x, y:f.y, z:f.z, ds:f.ds.slice()};
                    byTile[k] = old;
                    foot.push(old);
                }else {
                    old.z = Math.min(old.z, f.z);
                    old.ds = old.ds.concat(f.ds.filter(function(d){
                        return old.ds.indexOf(d) < 0;
                    }));
                }
            });
            var signature = engines.layoutOriginality.trackSignature(kind.type, best.steps), decor = [], seenDecor = {};
            foot.forEach(function(f){
                if (decor.length >= 24)return;
                for (var d = 0; d < 4; d++){
                    var q = engines.coordinates.add(f, d), k = engines.coordinates.key(q);
                    if (!byTile[k] && !seenDecor[k]){
                        seenDecor[k] = true;
                        decor.push(q);
                    }
                }
            });
            return {signature:signature, steps:best.steps, foot:foot, decor:decor, a:0, b:0, station:station, form:1, hill:h, height:Math.max.apply(null, best.foot.map(function(f){
                    return f.z;
                })), wide:true, special:0, inversions:best.steps.filter(function(t){
                    return engines.trackGeometry.inversionPiece(t.type);
                }).length, banked:best.steps.filter(function(t){
                    return [22, 23, 44, 45].indexOf(t.type) >= 0;
                }).length, free:true, features:best.names, searchStates:visits};
        }
        return {advance:advance, result:function(){
                return result;
            }, progress:function(){
                return depth + ' / ' + maxDepth + ' | ' + visits + ' branches';
        }};
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        createDesignJob: createDesignJob
    });
}
