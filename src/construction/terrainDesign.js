/*
 * Autonomous Park AI v0.22.0 – construction/terrainDesign
 * Terrain-aware design search and native spatial vocabulary.
 * Explicit dependencies: buildVolume, clearance, config, constructionCosts, constructionSpace, coordinates, courseQuality, designExperience, layoutOriginality, mapSurvey, nativeCapabilities, parkState, physics, proceduralDesign, qualityMemory, spatialAwareness, spatialFailures, trackCreativity, trackGeometry, trackKnowledge, trackLibrary, trackMacros, trackTerrain
 * Private variables and functions remain in this motor closure.
 */
function createTerrainDesignMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var terrainVocabularySource;
    var terrainVocabularyCache;

    function terrainVocabulary(k){
        var c = engines.nativeCapabilities.nativeCapability(k.type);
        if (!c || !c.circuit || !engines.nativeCapabilities.nativeTurns(k, false))return null;
        return {known:false, profile:engines.trackGeometry.trackProfile(k.type), native:true};
    }

    function terrainDesignAllowed(k){
        return !!(k && k.tracked && k.advanced && k.cat === 'rollercoaster' && state.trackSource !== 1 && state.legacyTracks && state.selfReview && terrainVocabulary(k));
    }

    function terrainMinimum(k){
        return engines.courseQuality.compactCoasterType(k.type) ? 27:32;
    }

    function terrainMaxPieces(k, budget){
        return Math.max(0, Math.min(112, Math.floor((budget - 3140) / Math.max(1, engines.constructionCosts.trackUnit(k) * 1.1))));
    }

    function terrainWorldPart(plot, f, station,kind){
        var p = engines.coordinates.translated(plot.origin, engines.coordinates.rotate(f, plot.dir)), z = plot.z + f.z;
        if (!engines.mapSurvey.inside(p.x, p.y))return null;
        if (plot.reservedAccess && z < plot.z + 32 && z + 48 > plot.z && engines.coordinates.contains(plot.reservedAccess, p))return null;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        if (!g || station && !g.hasOwnership || !engines.buildVolume.trackPartFree(p, z, es,kind))return null;
        var xyz=engines.spatialAwareness.observe(p,es);
        if(!engines.constructionSpace.volume(xyz,z,48,!!station,undefined,!station))return null;
        // Dry tunnels and fully enclosed stations are eligible. Native actions
        // remain authoritative for portals, terrain edits and support limits.
        var top = Math.max(engines.clearance.terrainTop(g), g.waterHeight || 0), height = station ? 32:48;
        var under = z + height <= g.baseZ && !g.waterHeight, transition = z < top && !under;
        if (transition && (station || g.waterHeight || !g.hasOwnership || !state.terrainWork || park.getFlag('forbidLandscapeChanges')))return null;
        if (park.getFlag('forbidHighConstruction') && z + height - g.baseZ > 144)return null;
        var crossing = es.some(function(e){
            return (e.type === 'track'||e.type==='footpath') && engines.clearance.knownVolume(e) && (z + 48 <= e.baseZ || z >= e.clearanceZ);
        });
        return {p:p, z:z, top:top, wet:!!g.waterHeight, crossing:crossing, underground:under, portal:transition, portalRisk:transition && !engines.trackTerrain.trackLandStructureSafe(p, - 1), clearance:Math.abs(z - top)};
    }

    function createTerrainDesignJob(kind, plot, budget, seed){
        var min = terrainMinimum(kind), cap = terrainMaxPieces(kind, budget);
        if (!terrainDesignAllowed(kind) || engines.qualityMemory.qualityHeld(kind) || cap < min)return null;
        var vocabulary = terrainVocabulary(kind), pr = vocabulary.profile, limitedHeight = park.getFlag('forbidHighConstruction');
        function allowedMacro(m){
            return engines.nativeCapabilities.nativeMacroAllowed(kind, m);
        }
        var cache = {}, validations = 0, visited = 0, blocked = 0, complete = false, best = [], signatures = {}, canonical = {}, maxDepth = 18, beam = seed % 3 === 0 ? 9:10, depth = 0, frontier = [], next = [], seen = {}, tasks = [], at = 0;
        var target = Math.min(cap, pr.large ? 100:kind.type === 4 || kind.type === 54 ? 45:[17, 52, 99, 102].indexOf(kind.type) >= 0 ? 87:74);
        var floor = - Math.min(192, plot.z - 16), initial = {x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0, floor:floor, terrain:{water:0, land:0, near:0, support:0, cross:0, parts:0, reach:0, transitions:0, contour:0, underground:0, portals:0, portalRisk:0, depth:0, lastWet:null, lastTop:null, lastZ:null}};
        function step(n, m){
            if (!n || !allowedMacro(m) || n.steps.length + m.seq.length > cap)return null;
            var v = engines.trackGeometry.nextTrack(n, m);
            if (!v)return null;
            var s = Object.assign({}, n.terrain), expected = n.expected || 1400;
            for (var i = n.steps.length; i < v.steps.length; i++){
                var t = v.steps[i];
                if (engines.spatialFailures.rememberedTerrainReject(kind, plot, plot.z, t)){
                    blocked++;
                    return null;
                }
                expected += engines.constructionCosts.trackPieceEstimate(kind, t, engines.constructionCosts.supportAt(t, plot, plot.z));
                if (expected * 1.10 + 1600 > budget)return null;
                for (var j = 0; j < t.parts.length; j++){
                    var f = t.parts[j], id = f.x + ',' + f.y + ':' + f.z + ':' + engines.trackLibrary.stationPiece(t.type);
                    if (!Object.prototype.hasOwnProperty.call(cache, id)){
                        cache[id] = terrainWorldPart(plot, f, engines.trackLibrary.stationPiece(t.type),kind);
                        validations++;
                    }
                    var c = cache[id];
                    if (!c){
                        blocked++;
                        return null;
                    }
                    s.parts++;
                    if (c.wet)s.water++; else s.land++;
                    if (c.underground){
                        s.underground++;
                        s.depth = Math.max(s.depth, c.clearance);
                    }
                    if (c.portal)s.portals++;
                    if (c.portalRisk)s.portalRisk++;
                    if (s.lastWet !== null && s.lastWet !== c.wet)s.transitions++;
                    s.lastWet = c.wet;
                    if (c.clearance <= 32)s.near++;
                    s.support += c.underground ? 0:Math.min(20, c.clearance / 16);
                    if (c.crossing)s.cross++;
                    // Count corresponding vertical track/terrain changes along the actual route.
                    if (s.lastTop !== null){
                        var dt = c.top - s.lastTop, dz = c.z - s.lastZ;
                        if (dt && dz && dt * dz > 0 && c.clearance <= 48)s.contour += Math.min(Math.abs(dt), Math.abs(dz)) / 8;
                    }
                    s.lastTop = c.top;
                    s.lastZ = c.z;
                    s.reach = Math.max(s.reach, Math.abs(f.x) + Math.abs(f.y));
                }
            }
            // Keep an energy estimate for the terrain ranking; not a native test.
            var ph = engines.physics.coasterPhysics({steps:v.steps});
            // Energy estimates guide path selection; native test settles performance.
            v.terrain = s;
            v.ph = ph;
            v.expected = expected;
            v.course = engines.courseQuality.courseStats(v.steps);
            return v;
        }
        var start = step(initial, engines.trackGeometry.macro(Array(plot.station || 3).fill(1), [], 'station', 0));
        if (!start)return null;
        var pair = engines.nativeCapabilities.nativeTurns(kind, pr.mouse), widePair = engines.nativeCapabilities.nativeTurns(kind, false), tight = pair[0] === 50, plain = [engines.trackGeometry.macro([pair[0]], [], 'terrain left', 2), engines.trackGeometry.macro([pair[1]], [], 'terrain right', 2)], wide = [engines.trackGeometry.macro([widePair[0]], [], 'wide left', 2), engines.trackGeometry.macro([widePair[1]], [], 'wide right', 2)],
        banked = pr.bank && engines.nativeCapabilities.nativeMacroAllowed(kind, engines.trackGeometry.macro([18, 44, 20], [], 'banked left', 7)) && engines.nativeCapabilities.nativeMacroAllowed(kind, engines.trackGeometry.macro([19, 45, 21], [], 'banked right', 7)) ? [engines.trackGeometry.macro([18, 44, 20], [], 'banked left', 7), engines.trackGeometry.macro([19, 45, 21], [], 'banked right', 7)]:null;
        var macros = [engines.trackGeometry.macro([0], [], 'straight', 0), engines.trackGeometry.macro([0, 0, 0], [], 'straight run', 0), engines.trackGeometry.macro([0, 0, 0, 0, 0, 0], [], 'shore run', 1)].concat(plain);
        if (tight)macros = macros.concat(wide);
        if (banked)macros = macros.concat(banked);
        if (engines.nativeCapabilities.nativeCapability(kind.type).sbend)macros = macros.concat([engines.trackGeometry.macro([38], [], 'S left', 6), engines.trackGeometry.macro([39], [], 'S right', 6)]);
        var hs = limitedHeight ? [2, 3, 4, 5]:kind.type === 4 || pr.mouse ? [2, 3, 4, 5]:pr.large || pr.inversions ? [5, 8, 12, 16]:[17, 52, 99, 102].indexOf(kind.type) >= 0 ? [5, 8, 11, 13]:[3, 5, 7, 9];
        var heights = hs.slice(seed % 2).concat(hs.slice(0, seed % 2));
        heights.forEach(function(h){
            if (2 * h + 5 <= cap - 10)macros.push(engines.trackMacros.hillMacro(h));
            var lift = [6].concat(Array(h).fill(4), [9]), drop = [12].concat(Array(h).fill(10), [15]);
            if (h + 2 <= cap - 10){
                var lm = engines.trackGeometry.macro(lift, lift.map(function(t, i){
                    return i;
                }), 'terrain climb ' + h, 8 + h);
                lm.climb = true;
                var dm = engines.trackGeometry.macro(drop, [], 'terrain descent ' + h, 7 + h);
                dm.descent = true;
                macros.push(lm, dm);
            }
        });
        if (!pr.vertical)for (var h = 1; h <= (seed % 3 === 0 ? Math.min(3, pr.mouse ? 1:3):Math.min(pr.airtime || pr.large ? 5:3, pr.mouse ? 2:5)); h++)macros.push(engines.trackMacros.airtimeMacro(h));
        // Recover the character-specific machinery of the older freeform
        // generator, including sustained banks and opposing helixes.
        if (seed % 3 !== 0)engines.trackMacros.freeMacros(pr).filter(function(m){
            return /sustained bank|wide banked|quarter helix|hyper twister/.test(m.name);
        }).slice(0, 6).forEach(function(m){
            if (allowedMacro(m))macros.push(m);
        });
        if (pr.vertical || pr.inversions || pr.large){
            [hs[1], hs[2], hs[3]].forEach(function(h){
                var m = pr.vertical ? engines.trackMacros.verticalHill(h):engines.trackMacros.steepHill(h);
                if (m)macros.push(m);
            });
        }
        if (pr.inversions)engines.trackMacros.freeMacros(pr).filter(function(m){
            return /loop|corkscrew/.test(m.name);
        }).slice(0, 5).forEach(function(m){
            macros.push(m);
        });
        if (pr.bank)engines.trackMacros.freeMacros(pr).filter(function(m){
            return /helix/.test(m.name);
        }).slice(0, 4).forEach(function(m){
            macros.push(m);
        });
        engines.trackMacros.learnedMacros(pr).slice(0, 8).forEach(function(m){
            if (allowedMacro(m))macros.push(m);
        });
        // Make turnaround options out of exact descriptor displacements. Solve
        // straight lengths between turns, then try real map clearance for each
        // return segment; additional slack can go around a blocked section.
        var patternCache = {};
        function patterns(dir){
            if (patternCache[dir])return patternCache[dir];
            var out = [];
            [plain].concat(banked ? [banked]:[]).forEach(function(pair){
                function walk(ds, d, x, y, slots, seq){
                    if (d === 0)out.push({turns:seq.slice(), slots:slots.slice(), x:x, y:y});
                    if (seq.length === (engines.courseQuality.compactCoasterType(kind.type) ? 5:4))return;
                    for (var hand = 0; hand < 2; hand++){
                        var q = engines.trackGeometry.nextTrack({x:0, y:0, d:d, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:100}, pair[hand]);
                        if (q && q.h === 0)walk(ds, q.d, x + q.x, y + q.y, slots.concat([q.d]), seq.concat([pair[hand]]));
                    }
                }
                walk([], dir, 0, 0, [dir], []);
            });
            var hit = {};
            out = out.filter(function(p){
                var id = p.turns.map(function(m){
                    return m.seq.join(',');
                }).join(';');
                if (hit[id])return false;
                hit[id] = true;
                return true;
            });
            out.sort(function(a, b){
                return a.turns.length - b.turns.length;
            });
            return patternCache[dir] = out;
        }
        function line(v, n, creative){
            if (n === 0)return v;
            if (n < 0 || n > cap)return null;
            // Substitute an unpowered hill on the return only when descriptor
            // endpoints, every real map volume and remaining energy still fit.
            if (creative && n >= 6 && !pr.vertical){
                for (var hh = Math.min(pr.mouse ? 2:4, Math.floor((n - 4) / 2)); hh >= 1; hh--){
                    var am = engines.trackMacros.airtimeMacro(hh), remain = n - am.seq.length;
                    if (remain < 0)continue;
                    var m = engines.trackGeometry.macro(am.seq.concat(Array(remain).fill(0)), [], 'terrain gravity return ' + hh, 10), q = step(v, m);
                    if (q && q.x === v.x + engines.config.DIRS[v.d][0] * n && q.y === v.y + engines.config.DIRS[v.d][1] * n && q.h === v.h && q.d === v.d)return q;
                }
            }
            return step(v, engines.trackGeometry.macro(Array(n).fill(0), [], 'return run ' + n, 0));
        }
        function close(v, p, variant){
            if (v.h !== 0 || v.bank || v.slope || (v.d & 4))return null;
            var run = p.slots.map(function(){
                return 0;
            }), dx = - v.x - p.x, dy = - v.y - p.y;
            function slots(d){
                var found = [];
                p.slots.forEach(function(x, i){
                    if (x === d)found.push(i);
                });
                return found;
            }
            function shift(d, n){
                if (!n)return true;
                var ss = slots(d);
                if (!ss.length)return false;
                run[ss[variant % ss.length]] += n;
                return true;
            }
            if (!shift(dx >= 0 ? 2:0, Math.abs(dx)) || !shift(dy >= 0 ? 1:3, Math.abs(dy)))return null;
            var length = v.steps.length + run.reduce(function(a, b){
                return a + b;
            }, 0) + p.turns.reduce(function(a, m){
                return a + m.seq.length;
            }, 0);
            if (length > cap)return null;
            // Shift path parallel to itself if a straight return hits a boundary,
            // or stretch a short legal return toward the affordable target.
            if (variant > 0){
                var extra = Math.min(variant === 1 ? 3:6, Math.floor((cap - length) / 2)), axis = (seed + variant) % 2;
                if (extra > 0){
                    for (var ax = 0; ax < 2; ax++){
                        var d = (axis + ax) % 2;
                        if (slots(d).length && slots(d + 2).length){
                            shift(d, extra);
                            shift(d + 2, extra);
                            break;
                        }
                    }
                }
            }
            for (var i = 0; i < run.length && v; i++){
                v = line(v, run[i], variant !== 0 && seed % 3 !== 0);
                if (v && i < p.turns.length)v = step(v, p.turns[i]);
            }
            return v && v.x === 0 && v.y === 0 && v.d === 0 && v.h === 0 ? v:null;
        }
        var goal = state.designGoals[kind.type], upgradeTries = 0, upgradeSeen = {};
        function improveClosed(v){
            if (upgradeTries >= 36 || pr.vertical)return null;
            var runs = [], at = 0, localTries = 0;
            while (at < v.steps.length){
                if (v.steps[at].type !== 0){
                    at++;
                    continue;
                }
                var startAt = at;
                while (at < v.steps.length && v.steps[at].type === 0)at++;
                if (at - startAt >= 6)runs.push({start:startAt, len:at - startAt});
            }
            runs.sort(function(a, b){
                return b.len - a.len || b.start - a.start;
            });
            for (var ri = 0; ri < Math.min(3, runs.length) && upgradeTries < 36 && localTries < 2; ri++){
                var r = runs[ri], max = Math.min(pr.mouse ? 2:4, Math.floor((r.len - 4) / 2));
                for (var hh = max; hh >= 1 && upgradeTries < 36 && localTries < 2; hh--){
                    var am = engines.trackMacros.airtimeMacro(hh), n = am.seq.length;
                    if (n > r.len)continue;
                    // Keep the entire original endpoint and train direction.
                    // Try hills near the beginning and midpoint of a return.
                    for (var a = 0; a < 2 && upgradeTries < 36 && localTries < 2; a++){
                        var at = r.start + (a ? Math.floor((r.len - n) / 2):0), key = engines.layoutOriginality.trackSignature(kind.type, v.steps) + ':' + at + ':' + hh;
                        if (upgradeSeen[key])continue;
                        upgradeSeen[key] = true;
                        upgradeTries++;
                        localTries++;
                        var seq = v.steps.map(function(t){
                            return t.type;
                        }), lifts = [];
                        v.steps.forEach(function(t, i){
                            if (t.lift)lifts.push(i);
                        });
                        seq.splice.apply(seq, [at, n].concat(am.seq));
                        var q = step(initial, engines.trackGeometry.macro(seq, lifts, 'contour circuit with gravity return', 0));
                        if (q && q.x === 0 && q.y === 0 && q.d === 0 && q.h === 0 ){
                            q.names = v.names.concat(['gravity return upgrade ' + hh]);
                            return q;
                        }
                    }
                }
            }
            return null;
        }
        function keep(v, upgraded){
            if (!v || v.x || v.y || v.d || v.h || v.bank || v.slope || v.steps.length < min || !v.steps.some(function(t){
                return t.lift;
            }))return;
            var inv = v.ph.inversions, d = {signature:engines.layoutOriginality.trackSignature(kind.type, v.steps), steps:v.steps, free:true, terrainCreative:true, station:plot.station || 3, hill:Math.max(1, Math.round(v.ph.drop / .09375 / 16)), height:Math.max.apply(null, v.foot.map(function(f){
                    return f.z;
                })), form:1, a:0, b:0, wide:true, special:0, inversions:inv, banked:0, features:v.names, searchStates:visited, physics:v.ph, terrainStats:v.terrain, decor:[]};
            d = engines.physics.optimizeLifts(d);
            d.physics = engines.physics.coasterPhysics(d);
            if (signatures[d.signature])return;
            var m = engines.layoutOriginality.layoutMetrics(d), char = engines.trackGeometry.trackCharacter(pr, d.steps), cq = engines.courseQuality.coasterCourseQuality(kind, d);
            d.banked = m.banked;
            if (!upgraded && [17, 52, 99, 102].indexOf(kind.type) >= 0 && cq.course.drops < 5){
                var richer = improveClosed(v);
                if (richer && richer.course.drops > cq.course.drops)keep(richer, true);
            }
            if (canonical[m.canonical] || kind.cat!=='rollercoaster' && goal && goal.severe && !engines.designExperience.goalMatch(d, goal))return;
            var match = engines.layoutOriginality.compareLayouts(kind.type, d, m);
            if(match.exact||match.globalRejected||kind.cat!=='rollercoaster'&&(state.profile===2&&match.near||engines.designExperience.designStats(kind.type,d).fail))return;
            var byTile = {}, foot = [];
            v.foot.forEach(function(f){
                var id = engines.coordinates.key(f), old = byTile[id];
                if (!old){
                    old = {x:f.x, y:f.y, z:f.z, ds:f.ds.slice()};
                    byTile[id] = old;
                    foot.push(old);
                }else{
                    old.z = Math.min(old.z, f.z);
                    old.ds = old.ds.concat(f.ds.filter(function(x){
                        return old.ds.indexOf(x) < 0;
                    }));
                }
            });
            d.foot = foot;
            var ts = v.terrain, score = cq.score * 2.7 + (goal && goal.direction === 'different' && engines.designExperience.goalMatch(d, goal) ? 45:0) + Math.min(ts.underground, 30) * (limitedHeight ? 3:1.6) - Math.min(ts.portals, 12) * 5 - (ts.portalRisk || 0) * 25 + Math.min(ts.depth, 96) * .12 + m.complexity * 2.7 + m.peaks * 18 + m.crossings * 18 + m.banked * 5 + Math.min(target, v.steps.length) * 2 + Math.min(30, ts.reach) * 1.5 + Math.min(8, ts.transitions) * 5 + Math.min(24, Math.min(ts.water, ts.land)) * 1.6 + Math.min(15, ts.contour) * 5 + Math.min(8, ts.cross) * 6 + (ts.near - ts.support * .3) / Math.max(1, ts.parts) * 40 + engines.trackKnowledge.characterScore(pr, m, v.steps) - v.ph.fastFlat * 6 - v.ph.wastedLift * 6 - Math.max(0, m.longest - (pr.large ? 24:pr.mouse ? 7:13)) * 2 - Math.max(0, v.steps.length - target) * .8 + Math.round(30 * (1 - match.similarity));
            score += engines.trackCreativity.score(kind,d,m)+engines.coasterEngineering.estimate(kind,d).score;
            d.terrainScore = score - (d.physics.ok?0:50) - (match.failedFamily?24:0) - (match.near?18:0);
            signatures[d.signature] = true;
            canonical[m.canonical] = true;
            best.push(d);
            best.sort(function(a, b){
                return b.terrainScore - a.terrainScore;
            });
            best = best.slice(0, 3);
        }
        function terrainRank(v){
            var t = v.terrain, ph = v.ph, turns = 0, last = 0;
            for (var i = 1; i < v.steps.length; i++){
                var dd = (v.steps[i].dir - v.steps[i - 1].dir + 4) % 4;
                if (dd === 1 || dd === 3){
                    if (last && last !== dd)turns += 2;
                    last = dd;
                    turns++;
                }
                if (v.steps[i].type === 38 || v.steps[i].type === 39)turns++;
            }
            var closeDist = Math.abs(v.x) + Math.abs(v.y), len = v.steps.length, hasLift = ph.drop > 0 || v.h !== 0 || v.steps.some(function(t){
                return t.lift;
            });
            return Math.min(7, v.course.drops) * 9 + Math.min(4, v.course.gravityRises) * 7 + Math.min(10, v.course.diagonal) * 2 - Math.max(0, v.course.liftGroups - 1) * 12 + t.underground / Math.max(1, t.parts) * (limitedHeight ? 20:12) - Math.min(t.portals, 12) * 3 - (t.portalRisk || 0) * 16 - Math.abs(v.h) * .24 + (hasLift ? 35:0) + Math.min(ph.drop, 25) * 2 + Math.min(len, target) * 1.1 + Math.min(20, turns) * 3 + Math.min(v.value, 70) * .45 + Math.min(t.reach, 24) * 1.4 + Math.min(t.transitions, 6) * 4 + Math.min(15, Math.min(t.water, t.land)) * 1.3 + Math.min(12, t.contour) * 3 + (t.near - t.support * .3) / Math.max(1, t.parts) * 25 - Math.max(0, len + closeDist - cap) * 5 - (depth > 7 ? closeDist * .45:0);
        }
        function courseRank(v){
            var t = v.terrain, ph = v.ph, turns = 0, last = 0;
            for (var i = 1; i < v.steps.length; i++){
                var dd = (v.steps[i].dir - v.steps[i - 1].dir + 4) % 4;
                if (dd === 1 || dd === 3){
                    if (last && last !== dd)turns += 2;
                    last = dd;
                    turns++;
                }
                if (v.steps[i].type === 38 || v.steps[i].type === 39)turns++;
            }
            var closeDist = Math.abs(v.x) + Math.abs(v.y), len = v.steps.length, hasLift = ph.drop > 0 || v.h !== 0 || v.steps.some(function(t){
                return t.lift;
            });
            var c = v.course;
            return Math.min(8, c.substantial) * 12 + Math.min(10, c.diagonal) * 3 + Math.min(4, c.drops - c.substantial) * 4 + Math.min(4, c.gravityRises) * 9 + Math.min(6, c.switches) * 4 + Math.min(3, c.inversions) * 12 - Math.max(0, c.liftGroups - 1) * 14 - Math.max(0, c.flatRatio - .4) * 22 + t.underground / Math.max(1, t.parts) * (limitedHeight ? 20:12) - Math.min(t.portals, 12) * 3 - (t.portalRisk || 0) * 16 - Math.abs(v.h) * .24 + (hasLift ? 35:0) + Math.min(ph.drop, 25) * 2 + Math.min(len, target) * 1.1 + Math.min(20, turns) * 3 + Math.min(v.value, 70) * .45 + Math.min(t.reach, 24) * 1.4 + Math.min(t.transitions, 6) * 4 + Math.min(15, Math.min(t.water, t.land)) * 1.3 + Math.min(12, t.contour) * 3 + (t.near - t.support * .3) / Math.max(1, t.parts) * 25 - Math.max(0, len + closeDist - cap) * 5 - (depth > 7 ? closeDist * .45:0);
        }
        function rank(v){
            var c = v.course, diverse = c.actualLeft && c.actualRight;
            return (seed % 3 === 0 ? terrainRank(v):courseRank(v)) + Math.min(24,v.terrain.cross*3) + (diverse ? (engines.courseQuality.compactCoasterType(kind.type) ? 50:22):0) + Math.min(3, Math.min(c.actualLeft, c.actualRight)) * (engines.courseQuality.compactCoasterType(kind.type) ? 6:2) + Math.min(2, c.offsets || 0) * 2;
        }
        function enqueue(v){
            if (!v)return;
            if (v.x === 0 && v.y === 0 && v.d === 0 && v.h === 0){
                keep(v);
                return;
            }
            var dist = Math.abs(v.x) + Math.abs(v.y);
            if (v.steps.length + Math.max(0, Math.floor(dist / 3) - 1) > cap)return;
            var id = v.x + ',' + v.y + ':' + v.d + ':' + v.h + ':' + (v.bank || 0) + ':' + (v.slope || 0) + ':' + Math.floor(v.steps.length / 5) + ':' + Number(v.course.actualLeft > 0) + Number(v.course.actualRight > 0) + ':' + v.names[v.names.length - 1], r = rank(v);
            if (seen[id] !== undefined && seen[id] >= r)return;
            seen[id] = r;
            next.push({v:v, r:r});
        }
        function prepare(){
            tasks = [];
            at = 0;
            // Probe multiple return shapes after each promising prefix. Interleave
            // closure and branching rather than greedily accepting the first fit.
            frontier.slice(0, 4).forEach(function(v){
                if (v.h !== 0 || v.bank || v.slope || (v.d & 4) || v.steps.length < Math.max(10, min - 26))return;
                var ps = patterns(v.d);
                if (engines.courseQuality.compactCoasterType(kind.type))ps = ps.slice().sort(function(a, b){
                    function bonus(p){
                        var c = engines.courseQuality.courseStats(p.turns.reduce(function(all, m){
                            return all.concat(m.seq.map(function(t){
                                return {type:t, lift:false};
                            }));
                        }, []));
                        return (v.course.actualLeft + c.actualLeft > 0 && v.course.actualRight + c.actualRight > 0 ? 10:0) - p.turns.length * .5;
                    }
                    return bonus(b) - bonus(a);
                });
                var off = (seed + depth) % Math.max(1, ps.length), choices = ps.slice(0, 3).concat(ps.slice(off).concat(ps.slice(0, off)).slice(0, 7));
                choices.filter(function(p, i, a){
                    return a.indexOf(p) === i;
                }).forEach(function(p){
                    tasks.push({v:v, p:p, variant:0});
                    tasks.push({v:v, p:p, variant:1 + (seed + depth) % 2});
                });
            });
            frontier.forEach(function(v, j){
                for (var k = 0; k < macros.length; k++){
                    var m = macros[(k + seed + depth + j) % macros.length];
                    if (m.descent && v.h <= floor + 16 || m.climb && v.h > 128 || m.lifts.length && v.steps.filter(function(t){
                        return t.lift;
                    }).length > 18)continue;
                    tasks.push({v:v, m:m});
                }
                engines.trackMacros.dynamicTrackMoves(pr, v, seed + depth + j).filter(allowedMacro).forEach(function(m){
                    tasks.push({v:v, m:m});
                });
            });
        }
        frontier = [start];
        prepare();
        function advance(maxBranches, msBudget){
            if (complete)return true;
            var begin = Date.now(), work = 0;
            while (work < maxBranches && (work === 0 || Date.now() - begin < msBudget)){
                if (at >= tasks.length){
                    if (++depth >= maxDepth || visited >= 2400 || !next.length || best.length >= 2 && depth >= 12 && best[0].steps.length >= target * .8){
                        complete = true;
                        return true;
                    }
                    next.sort(function(a, b){
                        return b.r - a.r;
                    });
                    // Preserve different headings, elevations and route regions in the beam.
                    var selected = [], heads = {};
                    // Always preserve a promising station-level prefix so vertical exploration
                    // cannot starve the complete closed-circuit return search.
                    {
                        var level = next.find(function(o){
                            return o.v.h === 0 && o.v.course.drops >= 2;
                        }) || next.find(function(o){
                            return o.v.h === 0 && o.v.ph.drop >= 4.5;
                        });
                        if (level && (seed % 3 !== 0 || start.terrain.underground || limitedHeight || next.some(function(o){
                            return o.v.terrain.underground;
                        }))){
                            selected.push(level.v);
                            heads[level.v.d + ':' + Math.sign(level.v.x) + ':' + Math.sign(level.v.y) + ':0' + (seed % 3 === 0 ? '':':' + Math.min(2, level.v.course.substantial))] = true;
                        }
                        // Keep another level prefix with room for a different return,
                        // even if its raw action count ranks below a long climb.
                        var shortLevel = next.filter(function(o){
                            return o.v.h === 0 && o.v.ph.drop >= 4.5 && (!level || o.v !== level.v);
                        }).sort(function(a, b){
                            function slack(o){
                                return o.r - Math.max(0, o.v.steps.length + Math.abs(o.v.x) + Math.abs(o.v.y) - cap + 12) * 7;
                            }
                            return slack(b) - slack(a);
                        })[0];
                        if (shortLevel && seed % 3 !== 0){
                            selected.push(shortLevel.v);
                            heads[shortLevel.v.d + ':' + Math.sign(shortLevel.v.x) + ':' + Math.sign(shortLevel.v.y) + ':0:' + Math.min(2, shortLevel.v.course.substantial)] = true;
                        }
                    }
                    // Preserve a genuinely different course prefix even under tight
                    // height limits, so the harder perimeter rule does not starve
                    // underground and small-park design searches.
                    var diverse = next.find(function(o){
                        var c = o.v.course;
                        return (c.actualLeft && c.actualRight) && o.v.h === 0 && o.v.ph.drop >= 4.5 && selected.indexOf(o.v) < 0;
                    });
                    if (diverse && selected.length < beam)selected.push(diverse.v);
                    next.forEach(function(o){
                        var k = o.v.d + ':' + Math.sign(o.v.x) + ':' + Math.sign(o.v.y) + ':' + Math.sign(o.v.h) + (seed % 3 === 0 ? '':':' + Math.min(2, o.v.course.substantial));
                        if (!heads[k] && selected.length < beam){
                            heads[k] = true;
                            selected.push(o.v);
                        }
                    });
                    next.forEach(function(o){
                        if (selected.length < beam && selected.indexOf(o.v) < 0)selected.push(o.v);
                    });
                    frontier = selected;
                    next = [];
                    seen = {};
                    prepare();
                    continue;
                }
                var task = tasks[at++];
                visited++;
                work++;
                if (task.m)enqueue(step(task.v, task.m)); else keep(close(task.v, task.p, task.variant));
                if (visited >= 2400){
                    complete = true;
                    return true;
                }
            }
            return false;
        }
        return {advance:advance, results:function(){
                return best.slice();
            }, progress:function(){
                return visited + ' branches | ' + validations + ' map volumes | ' + blocked + ' blocked | ' + best.length + ' viable';
            }, stats:function(){
                return {visited:visited, validations:validations, blocked:blocked};
        }};
    }

    function buildFreeDesign(kind, seed){
        var job = engines.proceduralDesign.createDesignJob(kind, seed);
        if (!job)return null;
        while (!job.advance(1000, 1000)){
        }
        return job.result();
    }

    // Site-led designer: start at a real accessible station and validate every
    // newly occupied native track volume while exploring a bounded route.
    // These are independently generated circuits, not rotations of a preset.
    registerInitializer(314, function () {
        terrainVocabularySource = null;
    });

    registerInitializer(315, function () {
        terrainVocabularyCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        buildFreeDesign: buildFreeDesign,
        createTerrainDesignJob: createTerrainDesignJob,
        terrainDesignAllowed: terrainDesignAllowed,
        terrainMaxPieces: terrainMaxPieces,
        terrainMinimum: terrainMinimum,
        terrainWorldPart: terrainWorldPart
    });
}
