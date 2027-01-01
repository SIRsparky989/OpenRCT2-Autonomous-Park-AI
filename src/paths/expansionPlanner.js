/*
 * Autonomous Park AI v0.22.0 – paths/expansionPlanner
 * Owns expansion planner responsibilities.
 * Explicit dependencies: buildPriority, buildVolume, clearance, config, constructionCosts, coordinates, corridorState, designCache, districtAcquisition, districtStrategy, growthMemory, growthSearch, landGeometry, libraryJobs, mapSurvey, moduleSettings, nativeObjects, parkAnalysis, parkState, pathGeometry, reserves, rideAccess, rightsPolicy, runtimeJobs, siteSearch, verticalSpace, workScheduler, zoneSurvey
 * Private variables and functions remain in this motor closure.
 */
function createExpansionPlannerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function growthRoutePlan(available, roots, budget, purchaseSearch){
        function no(reason){
            engines.corridorState.growthNote = reason;
            state.trace.push('Growth: ' + reason);
            return null;
        }
        if (!engines.moduleSettings.autoBuild() || !available.length || !roots.length && !state.growthTip || budget < 1200)return no('No eligible project, path root or cash budget');
        if (!engines.districtStrategy.speculativeDistrictAllowed())return no('Existing usable district reserved; seek a complete ride or targeted access instead');
        var existing = engines.districtStrategy.activeArea();
        if (existing && state.cycles - (existing.builtCycle === undefined ? state.cycles:existing.builtCycle) < 5)return no('Existing district reserved for five construction rounds');
        var usable = available.filter(function(it){
            return engines.buildVolume.growthEligible(it, budget);
        });
        if (!usable.length)return no('Not enough cash for a destination project');
        var cheapest = usable.reduce(function(v, it){
            return Math.min(v, engines.constructionCosts.estimate(it.kind, it.design));
        }, Infinity);
        var cap = isFinite(budget) ? Math.min(Math.max(0, budget - cheapest * 1.12), Math.max(0, park.cash - engines.reserves.financeReserve(engines.parkAnalysis.analyse()))):Infinity;
        if (cap < engines.growthSearch.GROWTH_PATH_ESTIMATE)return no('Corridor cash cap too low: ' + engines.config.money(cap));
        var range = Math.min(map.size.x+map.size.y, isFinite(cap) ? Math.floor(cap / engines.growthSearch.GROWTH_PATH_ESTIMATE):map.size.x+map.size.y), minRoom = engines.buildVolume.growthRoomMinimum(usable), onlyWater = usable.every(function(it){
            return engines.buildVolume.waterOnlyTrack(it.kind);
        });
        var underground = !onlyWater && usable.some(function(it){
            return it.kind.cat === 'rollercoaster' && (it.design||purchaseSearch);
        });
        if (range < 1)return no('Cannot fund a one-tile access corridor');
        var w = engines.workScheduler.workCell('growth-search-v224:' + onlyWater + ':' + underground), diag = w.diag || (w.diag = {samples:0, ownership:0, blocked:0, room:0, water:0});
        function describe(phase){
            engines.corridorState.growthNote = phase + ' | roots ' + (w.roots ? w.roots.length:w.rootResults ? w.rootResults.length:0) + ' | targets ' + (w.targets ? w.targets.length:0) + ' (water ' + (w.targets ? w.targets.filter(function(v){
                return v.water;
            }).length:0) + ') | tried ' + (w.try || 0) + ' | rejects: rights ' + diag.ownership + ', blocked ' + diag.blocked + ', room ' + diag.room;
        }
        describe('Surveying corridors');
        // Search a rotating bounded set of path ends and junctions; include the most
        // recent partial route even if its final segment is a ramp.
        if (!w.roots){
            if (!w.rootList){
                w.rootList = roots.slice(0, 48);
                var tip = state.growthTip;
                if (!purchaseSearch && tip && tip.until >= state.cycles)w.rootList.unshift(tip.p);
                w.rootAt = 0;
                w.rootResults = [];
                w.rootSeen = {};
            }
            var result = w.rootResults, seen = w.rootSeen;
            while (w.rootAt < w.rootList.length && result.length < 12){
                engines.growthMemory.growthCheckpoint();
                var r = engines.growthMemory.growthRoot(w.rootList[w.rootAt++]);
                if (!r)continue;
                var id = engines.coordinates.key(r.p) + ':' + r.z;
                if (seen[id])continue;
                seen[id] = true;
                var dirs = [];
                for (var d = 0; d < 4; d++){
                    var h = engines.growthMemory.growthStart(r, d);
                    if (h === null)continue;
                    if ([0, 1, - 1].some(function(c){
                        return engines.growthSearch.growthFits(engines.growthMemory.growthStep(r.p, d, h, c), [r.p]);
                    }))dirs.push(d);
                }
                if (dirs.length){
                    r.dirs = dirs;
                    result.push(r);
                }
            }
            w.roots = result;
            w.samples = [];
            w.ri = 0;
            w.targets = [];
            w.at = 0;
        }
        function accept(candidate){
            return purchaseSearch?engines.districtAcquisition.quoteDistrict(usable,candidate,budget,purchaseSearch.scarcity):candidate;
        }
        var quick = underground && park.getFlag('forbidHighConstruction') ? null:engines.growthSearch.quickGrowth(w.roots, range, minRoom, cap, onlyWater,purchaseSearch?accept:null);
        if (quick){
            engines.corridorState.growthNote = quick.label;
            state.trace.unshift(quick.label + ' | ' + (quick.strategicAccess||quick).areaRoom + ' contiguous buildable tiles');
            return quick;
        }
        // Each candidate is a ground-height target in a genuinely roomy district.
        // First sample the cardinal directions, then offsets for curved approaches.
        var lengths = [2, 3, 5, 8, 12, 17, 24, 32, 40, 48], offsets = [0, 3, - 3, 6, - 6, 10, - 10];
        while (!w.ranked && w.ri < w.roots.length){
            var root = w.roots[w.ri];
            if (!w.samples.length){
                root.dirs.forEach(function(d){
                    lengths.forEach(function(l){
                        if (l > range)return;
                        offsets.forEach(function(o){
                            var p = engines.coordinates.add(root.p, d, l);
                            if (o)p = engines.coordinates.add(p, (d + 1) % 4, o);
                            if (engines.coordinates.dist(root.p, p) <= range)w.samples.push({p:p, r:root, d:d, offset:o, length:l});
                        });
                    });
                });
                w.at = 0;
            }
            while (w.at < w.samples.length){
                engines.growthMemory.growthCheckpoint();
                var v = w.samples[w.at++], g = engines.mapSurvey.surface(engines.mapSurvey.elements(v.p.x, v.p.y));
                diag.samples++;
                if (!g || !g.hasOwnership){
                    diag.ownership++;
                    continue;
                }
                // Every route changes height in 16-world-unit steps. Align the
                // landing to the root's edge grade, AT or above the water.
                var base = Math.max(engines.clearance.terrainTop(g), g.waterHeight > 0 ? g.waterHeight:0), aligned = base + (16 - ((base - root.z) % 16 + 16) % 16) % 16;
                var levels = engines.verticalSpace.candidateLevels(g,engines.mapSurvey.elements(v.p.x,v.p.y),root.z,engines.coordinates.dist(root.p,v.p),underground);
                for (var zi = 0; zi < levels.length; zi++){
                    var z = levels[zi], distance = engines.coordinates.dist(root.p, v.p);
                    if (!engines.buildVolume.growthLandingAllowed(onlyWater, g, z) || Math.abs(z - root.z) / 16 >= distance || !engines.buildVolume.growthDistrictSpace(v.p, z, underground)){
                        diag.blocked++;
                        continue;
                    }
                    var n = 0, near = 0;
                    for (var dx = - 4; dx <= 4; dx += 2)for (var dy = - 4; dy <= 4; dy += 2){
                        var q = {x:v.p.x + dx, y:v.p.y + dy};
                        if (engines.buildVolume.growthDistrictSpace(q, z, underground))n++;
                        if (Math.abs(dx) + Math.abs(dy) <= 4 && engines.pathGeometry.hasAnyPath(q, z))near++;
                    }
                    // The sample is only a shortlist: contiguous volume is verified
                    // at the actual landing, with the future path removed from room.
                    if (n < Math.max(3, Math.ceil(minRoom / 3))){
                        diag.room++;
                        continue;
                    }
                    var id = engines.coordinates.key(root.p) + ':' + root.z + '>' + engines.coordinates.key(v.p) + ':' + z;
                    if (state.expansionBlocked[id] > state.cycles)continue;
                    var dest = Object.assign({}, v, {z:z, key:id, water:g.waterHeight > 0, underground:z + 32 <= g.baseZ, rank:(purchaseSearch&&engines.rightsPolicy.offered(engines.mapSurvey.surface(engines.mapSurvey.rawElements(v.p.x,v.p.y)),0)?-18:0)+distance + Math.abs(root.z - z) / 16 + Math.abs(v.offset) * .25 - n * .25 + near * .5 + Math.abs(z - aligned) / 32 - (underground && z + 32 <= g.baseZ && park.getFlag('forbidHighConstruction') ? 8:0)});
                    w.targets.push(dest);
                    if (dest.water)diag.water++;
                }
                // Do not exhaust hundreds of candidates in one direction before a
                // useful nearby water or land landing can be tried.
                if (w.targets.length >= 40)break;
            }
            w.samples = [];
            w.ri++;
            // Use the nearest useful roots first. Try up to six roots in a round
            // rather than exhaustively sampling the entire park.
            if (w.targets.length >= 16 || w.targets.length >= 8 && w.ri >= 2)break;
            if (w.ri >= 6)break;
        }
        if (!w.ranked){
            w.targets.sort(function(a, b){
                return a.rank - b.rank;
            });
            var targetGroups = {}, first = [], later = [];
            w.targets.forEach(function(v){
                var k = engines.coordinates.key(v.r.p) + ':' + v.d + ':' + Math.sign(v.offset) + ':' + (v.water ? 'water':v.underground ? 'underground':'land');
                if (!targetGroups[k]){
                    targetGroups[k] = 1;
                    first.push(v);
                }else later.push(v);
            });
            w.targets = first.concat(later).slice(0, 16);
            w.ranked = true;
            w.try = 0;
        }
        function makePlan(v, route){
            if (route.length < 2 || route.length > range)return null;
            // A saved search can span decision rounds. Recheck the root, EVERY
            // segment and the current destination against live tiles and budget.
            var live = engines.growthMemory.growthRoot({x:v.r.p.x, y:v.r.p.y, z:v.r.z});
            if (!live || engines.growthMemory.growthStart(live, route[0].d) !== route[0].inZ)return null;
            var checked = [], planned = [live.p];
            for (var i = 0; i < route.length; i++){
                var t = Object.assign({}, route[i]);
                if (!engines.growthSearch.growthFits(t, planned))return null;
                checked.push(t);
                planned.push(t.p);
            }
            route = checked;
            var portals = route.filter(function(t){
                return !!t.terrain;
            }).length, trees = route.reduce(function(n, t){
                return n + (t.trees ? t.trees.length:0);
            }, 0);
            if (portals > 6 || trees > 8 || engines.expansionProject.routeCost(route) > cap)return null;
            var last = route[route.length - 1];
            if (last.sd !== null || last.z !== v.z || !engines.coordinates.same(last.p, v.p) || !engines.buildVolume.growthLandingAllowed(onlyWater, engines.mapSurvey.surface(engines.mapSurvey.elements(last.p.x, last.p.y)), last.z))return null;
            var room = engines.growthSearch.growthRoom(last.p, last.z, route.slice(0, - 1).map(function(t){
                return t.p;
            }), v.underground ? Math.max(12, minRoom):minRoom, underground);
            if (!room)return null;
            var under = route.some(function(t){
                var g = engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x, t.p.y));
                return g && !t.terrain && g.baseZ >= t.z + (t.sd === null ? 32:48);
            });
            var over = route.some(function(t){
                var g = engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x, t.p.y));
                return g && t.z > engines.clearance.terrainTop(g);
            });
            var wet = engines.buildVolume.districtHeight(last.p, last.z) === 'water deck', ramps = route.some(function(t){
                return t.sd !== null;
            });
            var label = (wet ? 'Water deck':under && over ? 'Multi-level':under ? 'Tunnel':over ? 'Bridge':ramps ? 'Sloped':'Ground') + ' growth access (' + engines.coordinates.key(last.p) + ')';
            return accept({expansion:true, strategic:true, areaRoom:room, route:route, materials:live.m, key:v.key, budget:cap, score:state.profile === 2 ? 220:160, label:label});
        }
        while (w.try < w.targets.length){
            describe('Routing ' + (w.targets[w.try].water ? 'water deck':'land') + ' ' + (w.try + 1) + '/' + w.targets.length);
            var v = w.targets[w.try], r = v.r, tw = engines.workScheduler.workCell('growth-target:' + w.try);
            // Fast straight trials: vary bridge/depth and both ends of the ramps.
            // Unlike the previous corridor, every candidate explicitly returns to
            // the target's ground height. Flat-tile turns are handled by A* below.
            if (!tw.patterns){
                tw.patterns = [];
                tw.pi = 0;
                if (!v.offset){
                    var start = engines.growthMemory.growthStart(r, v.d), n = v.length;
                    if (start !== null && (v.z - start) % 16 === 0){
                        var levels = [0, 1, - 1, 2, - 2, 3, - 3, 4, - 4, 5, - 5, 6, - 6];
                        levels.forEach(function(l){
                            var top = start + l * 16, delta = (v.z - top) / 16, ramps = Math.abs(l) + Math.abs(delta);
                            if (!Number.isInteger(delta) || ramps + 1 > n)return;
                            var slack = n - ramps - 1;
                            for (var a = 0; a <= Math.min(slack, 3); a++)for (var b = 1; b <= Math.min(slack - a + 1, 3); b++)tw.patterns.push({l:l, delta:delta, a:a, b:b});
                        });
                    }
                }
            }
            while (tw.pi < tw.patterns.length){
                var pattern = tw.patterns[tw.pi];
                if (!tw.pattern){
                    engines.growthMemory.growthCheckpoint();
                    tw.pattern = {route:[], prev:r.p, h:engines.growthMemory.growthStart(r, v.d), j:0, bad:false};
                }
                var pp = tw.pattern;
                // b = count of flats AFTER the return slope, so the final tile is a flat landing.
                while (!pp.bad && pp.j < v.length){
                    engines.growthMemory.growthCheckpoint();
                    var j = pp.j, c = j >= pattern.a && j < pattern.a + Math.abs(pattern.l) ? Math.sign(pattern.l):j >= v.length - pattern.b - Math.abs(pattern.delta) && j < v.length - pattern.b ? Math.sign(pattern.delta):0;
                    var t = engines.growthMemory.growthStep(pp.prev, v.d, pp.h, c);
                    if (!engines.growthSearch.growthFits(t, [r.p].concat(pp.route.map(function(t){
                        return t.p;
                    })))){
                        pp.bad = true;
                        break;
                    }
                    pp.route.push(t);
                    pp.prev = t.p;
                    pp.h = t.endZ;
                    pp.j++;
                }
                if (!pp.bad){
                    engines.growthMemory.growthCheckpoint();
                    var p = makePlan(v, pp.route);
                    if (p){
                        engines.corridorState.growthNote = p.label;
                        state.trace.unshift(p.label + ' | ' + (p.strategicAccess||p).areaRoom + ' contiguous buildable tiles | ' + pp.route.length + ' tiles / ' + pp.route.filter(function(t){
                            return t.sd !== null;
                        }).length + ' ramps');
                        return p;
                    }
                }
                tw.pi++;
                tw.pattern = null;
            }
            // Small target-directed A* for a bend, nonuniform terrain or staggered slopes.
            // Each node includes direction and incoming edge Z; no 2D shortcuts through a ride.
            if (!tw.todo){
                tw.todo = [{p:r.p, endZ:r.z, sd:r.sd, d: - 1, route:[], g:0, f:0}];
                tw.seen = {};
                tw.nodes = 0;
            }
            var maxNodes = [120, 220, 360][state.profile];
            while (tw.todo.length && tw.nodes < maxNodes){
                engines.growthMemory.growthCheckpoint();
                tw.todo.sort(function(a, b){
                    return a.f - b.f || a.g - b.g;
                });
                var node = tw.todo.shift();
                tw.nodes++;
                if (engines.coordinates.same(node.p, v.p) && node.route.length){
                    var plan = makePlan(v, node.route);
                    if (plan){
                        engines.corridorState.growthNote = plan.label;
                        state.trace.unshift(plan.label + ' | ' + (plan.strategicAccess||plan).areaRoom + ' contiguous buildable tiles | ' + node.route.length + ' tiles / ' + tw.nodes + ' route states');
                        return plan;
                    }
                }
                if (node.route.length >= range || node.route.length + engines.coordinates.dist(node.p, v.p) > range)continue;
                for (var d = 0; d < 4; d++){
                    var first = !node.route.length, edge = first ? engines.growthMemory.growthStart(r, d):node.endZ;
                    if (edge === null || !first && (d === engines.coordinates.rev(node.d) || node.sd !== null && d !== node.d))continue;
                    var cs = [0, 1, - 1];
                    for (var k = 0; k < cs.length; k++){
                        var t = engines.growthMemory.growthStep(node.p, d, edge, cs[k]);
                        if (!engines.growthSearch.growthFits(t, [r.p].concat(node.route.map(function(q){
                            return q.p;
                        }))))continue;
                        var g = node.g + engines.expansionProject.estimate(t)/300 + (cs[k] !== 0 ? .18:0) + (node.d >= 0 && d !== node.d ? .1:0), id = engines.coordinates.key(t.p) + ':' + t.endZ + ':' + d + ':' + t.sd, heur = engines.coordinates.dist(t.p, v.p) + Math.abs(t.endZ - v.z) / 16;
                        if (tw.seen[id] !== undefined && tw.seen[id] <= g)continue;
                        tw.seen[id] = g;
                        tw.todo.push({p:t.p, endZ:t.endZ, sd:t.sd, d:d, route:node.route.concat([t]), g:g, f:g + heur * 1.25});
                    }
                }
            }
            w.try++;
        }
        describe('No validated district');
        state.trace.push('Growth: ' + engines.corridorState.growthNote);
        return null;
    }

    function expansionPlan(available, roots, profile, budget){
        var district = growthRoutePlan(available, roots, budget);
        if (district)return district;
        return legacyExpansionPlan(available, roots, profile, budget);
    }

    function legacyExpansionPlan(available, roots, profile, budget, purchaseSearch){
        // Bounded search, then check whether an actual supported ride can fit beyond the corridor.
        if (!roots.length || budget < 1200){
            state.trace.unshift('Expansion: no owned normal path or insufficient budget');
            return null;
        }
        if (!available.some(function(a){
            return !a.kind.flat || engines.pathGeometry.materials(engines.mapSurvey.flatPath(engines.mapSurvey.elements(roots[0].x, roots[0].y), true) || {flags:0});
        }))return null;
        // First try a short useful corridor, including height changes across tracks.
        // The old one-way straight-ramp corridor is superseded by growthRoutePlan.
        var ew = engines.workScheduler.workCell("expand-main"), candidates = ew.candidates || (ew.candidates = []), max = Math.min(map.size.x+map.size.y,Number.isFinite(budget)?Math.floor(budget/500):map.size.x+map.size.y), expanded = ew.expanded || 0, limit = purchaseSearch ? 900:360;
        var rootWork = engines.workScheduler.workCell('expand-frontiers'), rootList = rootWork.list || (rootWork.list = roots.slice(0, engines.runtimeJobs.slicedRuntime ? 96:roots.length)), searchRoots = rootWork.results || (rootWork.results = []);
        for (var ri = rootWork.at || 0; ri < rootList.length; ri++){
            rootWork.at = ri;
            engines.workScheduler.workCheck();
            var root = rootList[ri], m = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, root.z);
            if (m && engines.config.DIRS.some(function(_, d){
                return [ - 1, 0, 1].some(function(c){
                    return engines.growthSearch.growthFits(engines.growthMemory.growthStep(root, d, m.z, c), [root]);
                });
            }))searchRoots.push(root);
            rootWork.at = ri + 1;
        }
        searchRoots = searchRoots.slice();
        var minRoom = engines.buildVolume.growthRoomMinimum(available);
        var zones = engines.workScheduler.workOnce("expand-zones", function(){
            if(!purchaseSearch)return engines.zoneSurvey.zoneTargets(engines.runtimeJobs.slicedRuntime ? 192:0);
            var zones=[],r=roots[0], radius=engines.mapSurvey.landPreview ? engines.mapSurvey.landPreview.radius:12;
            [2,4,6,9,13,18,24,32,40].forEach(function(n){
                if(n>radius)return;
                for(var d=0;d<4;d++)[-3,0,3].forEach(function(off){
                    var q=engines.coordinates.add(engines.coordinates.add(r,d,n),(d+1)%4,off),
                    g=engines.mapSurvey.surface(engines.mapSurvey.rawElements(q.x,q.y));
                    if(!engines.rightsPolicy.offered(g,0))return;
                    var es=engines.mapSurvey.elements(q.x,q.y);
                    engines.verticalSpace.candidateLevels(g,es,r.z,engines.coordinates.dist(q,r),true).slice(0,3).forEach(function(z){
                        if(engines.buildVolume.stationSpace(q,z))zones.push({p:q,z:z,room:30,height:engines.buildVolume.heightClass(q,z)});
                    });
                });
            });
            return zones;
        }).slice();
        zones.sort(function(a, b){
            return b.room - a.room;
        });
        // Rotate through equally roomy zones instead of always choosing the first patch of desert.
        var zi = zones.length ? (state.cycles * 7) % zones.length:0;
        zones = zones.slice(zi).concat(zones.slice(0, zi)).slice(0, 48);
        // After repeated failure, pick an explicit distant target on a different sector/layer.
        // Limit route search per cycle; rotate goals on subsequent expansion attempts.
        var goal = null;
        if (searchRoots.length){
            var reachable = zones.filter(function(q){
                var nearest = searchRoots.reduce(function(m, r){
                    return Math.min(m, engines.coordinates.dist(r, q.p) + Math.ceil(Math.abs((r.z === undefined ? q.z:r.z) - q.z) / 16));
                }, 9999);
                return nearest >= (purchaseSearch?2:8) && nearest <= max - 3;
            });
            if (reachable.length)goal = reachable[Math.floor(state.cycles / 3) % reachable.length];
        }
        if (goal)state.trace.unshift('Global expansion target ' + engines.coordinates.key(goal.p) + ' Z ' + goal.z + ' (' + goal.height + '); route limit ' + max);
        function zoneDistance(p, z){
            if (goal)return engines.coordinates.dist(goal.p, p) + Math.abs(goal.z - z) / 16;
            var best = 999;
            zones.forEach(function(a){
                var d = engines.coordinates.dist(a.p, p) + Math.abs(a.z - z) / 8 - a.room / 30;
                if (d < best)best = d;
            });
            return best;
        }
        var rootLimit = engines.runtimeJobs.slicedRuntime ? [2, 3, 4][state.profile]:[4, 8, 12][state.profile], rankedRoots = searchRoots.map(function(r, i){
            var m = engines.mapSurvey.flatPath(engines.mapSurvey.elements(r.x, r.y), true, r.z);
            return {p:r, score:zoneDistance(r, m.z), i:i};
        }).sort(function(a, b){
            return a.score - b.score || a.i - b.i;
        });
        var mainRoots = rankedRoots.slice(0, Math.ceil(rootLimit / 2)), tail = rankedRoots.slice(mainRoots.length), offset = tail.length ? (state.cycles * 3) % tail.length:0;
        searchRoots = mainRoots.concat(tail.slice(offset).concat(tail.slice(0, offset)).slice(0, rootLimit - mainRoots.length)).map(function(a){
            return a.p;
        });
        state.trace.push('Global zones: ' + zones.length + ' sampled open areas; ' + searchRoots.length + ' eligible frontier starts');
        searchRoots.forEach(function(root){
            var m = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, root.z);
            if (!m)return;
            var rw = engines.workScheduler.workCell("root:" + engines.coordinates.key(root) + ":" + m.z);
            if (rw.done)return;
            var todo = rw.todo || (rw.todo = [{p:root, z:m.z, sd:null, d: - 1, route:[], endZ:m.z}]), head = rw.head || 0, seen = rw.seen || (rw.seen = {});
            while (head < todo.length && head < limit){
                rw.head = head;
                rw.todo = todo;
                engines.workScheduler.workCheck();
                if (zones.length && head % (goal ? 2:8) === 0 && todo.length - head > 8){
                    var rest = todo.slice(head);
                    rest.forEach(function(a){
                        if (a.rank === undefined)a.rank = zoneDistance(a.p, a.endZ) + a.route.length * .45;
                    });
                    rest.sort(function(a, b){
                        return a.rank - b.rank;
                    });
                    todo = todo.slice(0, head).concat(rest);
                }
                var n = todo[head++];
                expanded++;
                ew.expanded = expanded;
                rw.head = head;
                rw.todo = todo;
                if (n.route.length >= 3 && n.sd === null && engines.buildVolume.stationSpace(n.p, n.z)){
                    // Cheap sample before full landing assessment; prefer different layers on stagnation.
                    var room = 0;
                    for (var dx = - 4; dx <= 4; dx += 2)for (var dy = - 4; dy <= 4; dy += 2)if (engines.buildVolume.stationSpace({x:n.p.x + dx, y:n.p.y + dy}, n.z))room++;
                    if (room >= Math.max(3, Math.ceil(minRoom / 3))){
                        var id = engines.coordinates.key(root) + '>' + engines.coordinates.key(n.p) + ':' + n.z;
                        if (!(state.expansionBlocked[id] > state.cycles))candidates.push({route:n.route, root:root, m:m, key:id, room:room * 3, score:room * 3 - n.route.length * .5 + (engines.buildVolume.heightClass(n.p,n.z)!=='surface'?12:0) - (goal ? zoneDistance(n.p, n.z) * 2:0)});
                    }
                }
                if (n.route.length >= max)continue;
                for (var d = 0; d < 4; d++){
                    if (n.d >= 0 && d === engines.coordinates.rev(n.d) || n.sd !== null && d !== n.d)continue;
                    var q = engines.coordinates.add(n.p, d), planned = n.route.map(function(t){
                        return t.p;
                    });
                    if (engines.coordinates.same(q, root) || engines.coordinates.contains(planned, q))continue;
                    for (var change = - 1; change <= 1; change++){
                        var base = n.endZ + (change < 0 ? - 16:0), sd = change === 0 ? null:change > 0 ? d:engines.coordinates.rev(d), endZ = n.endZ + change * 16;
                        var id2 = engines.coordinates.key(q) + ':' + endZ + ':' + d + ':' + sd, t = engines.growthMemory.growthStep(n.p, d, n.endZ, change);
                        if (seen[id2] || !engines.growthSearch.growthFits(t, planned) || t.terrain && n.route.filter(function(t){
                            return !!t.terrain;
                        }).length >= 6)continue;
                        seen[id2] = true;
                        todo.push({p:q, z:base, sd:sd, d:d, route:n.route.concat([t]), endZ:endZ});
                    }
                }
            }
            rw.done = true;
        });
        candidates.sort(function(a, b){
            return b.score - a.score;
        });
        // Distribute landing trials across height layers and distant sectors rather than six nearby variants.
        var diverse = [], groups = {}, remaining = [];
        candidates.forEach(function(c){
            var t = c.route[c.route.length - 1], k = Math.floor(t.p.x / 6) + ',' + Math.floor(t.p.y / 6) + ':' + t.z;
            if (!groups[k]){
                groups[k] = true;
                diverse.push(c);
            }else remaining.push(c);
        });
        candidates = diverse.concat(remaining);
        // Strategic purchase can use a validated connected site before a complete ride layout exists.
        if(purchaseSearch&&purchaseSearch.strategic){
            var dw=engines.workScheduler.workCell('district-landings');
            for(var ci=dw.at||0;ci<Math.min(candidates.length,16);ci++){
                dw.at=ci;engines.workScheduler.workCheck();
                var dc=candidates[ci],dp=engines.districtAcquisition.quoteDistrict(available,dc,budget,purchaseSearch.scarcity);
                if(dp)return dp;
                dw.at=ci+1;
            }
        }
        // Test a small number of landings in a temporary JS tile view. No game tiles modified.
        var kinds = available.slice().sort(engines.buildPriority.compareBuild);
        for (var i = 0; i < Math.min(candidates.length, engines.libraryJobs.mobileLibrary() ? 2:6); i++){
            var c = candidates[i], last = c.route[c.route.length - 1], saved = {}, ok = false, chosen = null, chosenSite = null, createdCache = !engines.mapSurvey.tileCache;
            if (engines.expansionProject.routeCost(c.route) > budget)continue;
            var lw = engines.workScheduler.workCell("landing:" + i);
            if (lw.rejected)continue;
            var oldPrefix = engines.workScheduler.planningWork && engines.workScheduler.planningWork.prefix;
            if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = (oldPrefix || "") + "landing:" + i + ":";
            try{
                if(createdCache)engines.mapSurvey.tileCache={};
                c.route.forEach(function(t, j){
                    var k = engines.coordinates.key(t.p);
                    saved[k] = engines.mapSurvey.rawElements(t.p.x, t.p.y);
                    var next = c.route[j + 1];
                    engines.mapSurvey.tileCache[k] = saved[k].concat([{type:'footpath', isGhost:false, isQueue:false, baseZ:t.z, clearanceZ:t.z + (t.sd === null ? 32:48), slopeDirection:t.sd, edges:(1 << engines.coordinates.rev(t.d)) | (next ? 1 << next.d:0), surfaceObject:c.m.flags === 0 ? c.m.object:null, railingsObject:c.m.railings, object:c.m.flags === 2 ? c.m.object:null}]);
                });
                // Ensure the landing can support a real project with existing queue/exit constraints.
                engines.rideAccess.connectionCache = lw.connections || (lw.connections = {});
                for (var j = 0; j < Math.min(kinds.length, 4) && !ok; j++){
                    var item = kinds[j];
                    if (item.kind.flat && (!engines.pathGeometry.materials(c.m) || !engines.nativeObjects.objects('station').some(function(o){
                        return !!o;
                    })))continue;
                    engines.designCache.activeDesign = item.design || null;
                    var a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(last.p.x, last.p.y), true, last.z);
                    if (!a)continue;
                    for (var d = 0; d < 4 && !ok; d++){
                        var ss = engines.siteSearch.sites(item.kind, last.p, d, a, profile, last.p, []);
                        var viable = ss.filter(function(site,si){
                            var rideCost=engines.constructionCosts.estimate(item.kind,item.design,site,a.z)+site.paths.length*120;
                            var routeCost=engines.expansionProject.routeCost(c.route);
                            if(budget<rideCost+routeCost)return false;
                            if(!purchaseSearch)return true;
                            var lots=engines.landGeometry.purchaseFootprint(item,site,a.z,'route:'+j+':'+d+':'+si,c.route);
                            if(!lots||!lots.length)return false;
                            var cost=park.getFlag('noMoney')?0:lots.reduce(function(n,t){return n+engines.landGeometry.landCosts(t.setting);},0);
                            var reserve=Math.ceil(1.15*(rideCost+(site.portals||[site]).length*400))+routeCost;
                            return Number.isSafeInteger(cost)&&cost>=0&&cost<=engines.landGeometry.landQuoteLimit(budget,reserve,state.profile,purchaseSearch.scarcity,state.spaceMisses)&&budget>=reserve+cost;
                        })[0];
                        if (viable){
                            ok = true;
                            chosen = item;
                            chosenSite = viable;
                        }
                    }
                }
            }finally{
                Object.keys(saved).forEach(function(k){
                    engines.mapSurvey.tileCache[k] = saved[k];
                });
                if(createdCache)engines.mapSurvey.tileCache=null;
                engines.designCache.activeDesign = null;
                engines.rideAccess.connectionCache = {};
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = oldPrefix;
            }
            if (!ok){
                lw.rejected = true;
                if(!purchaseSearch)state.expansionBlocked[c.key] = state.cycles + 6;
            }
            if (ok){
                state.trace.unshift('Expansion: ' + expanded + ' search states; ' + c.route.length + ' tiles; ' + c.route.filter(function(t){
                    return t.sd !== null;
                }).length + ' slopes; landing Z ' + last.z + ' (' + engines.buildVolume.heightClass(last.p, last.z) + '); future ' + chosen.kind.name);
                return {expansion:true, route:c.route, materials:c.m, key:c.key, budget:budget, score:Math.min(100, chosen.score), label:'Open building area for ' + chosen.kind.name + ' (' + engines.coordinates.key(last.p) + ')', project:{item:chosen, site:chosenSite, z:last.z}};
            }
        }
        var district = purchaseSearch ? null : engines.districtStrategy.strategicArea(available, candidates, budget);
        if (district)return district;
        state.trace.unshift('Expansion blocked: ' + expanded + ' search states from ' + searchRoots.length + '/' + roots.length + ' usable starts; ' + candidates.length + ' landings; no validated destination in bounded scan');
        return null;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        expansionPlan: expansionPlan,
        growthRoutePlan: growthRoutePlan,
        legacyExpansionPlan: legacyExpansionPlan
    });
}
