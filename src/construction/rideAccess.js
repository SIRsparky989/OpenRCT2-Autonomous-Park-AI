/*
 * Autonomous Park AI v0.22.0 – construction/rideAccess
 * Owns ride access responsibilities.
 * Explicit dependencies: buildVolume, config, coordinates, entranceSeed, mapSurvey, nativeObjects, parkState, pathGeometry, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createRideAccessMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var accessReplan;
    var connectionCache;

    function queueTarget(kind, guests){
        return engines.adaptiveQueue.initialTarget(kind, guests, engines.designCache.activeDesign);
    }

    function sceneryObject(){
        return engines.nativeObjects.objects('small_scenery').filter(function(o){
            return o && typeof o.index === 'number' && /tree|pine|oak|bush|shrub/i.test(String(o.name || '') + ' ' + String(o.identifier || ''));
        })[0] || null;
    }

    // An exit can face an existing connected normal path (or a planned normal trunk).
    // No new path tile is needed in that case, and the native portal action creates
    // the access edge. Never borrow another ride's queue or a disconnected path.
    function reusableExit(goal, z, planned, queue, forbidden, root){
        if (engines.coordinates.contains(forbidden, goal) || engines.coordinates.contains(queue, goal))return false;
        return engines.coordinates.contains(planned, goal) || !!(engines.pathGeometry.normal(goal, z) && connected(root, goal, z));
    }

    // Route backwards from the required exit pad to a normal path; only commit an induced, one-tile-wide route.
    function exitRoute(goal, z, a, planned, queue, forbidden, maxLen, root){
        var w = engines.workScheduler.workCell("exit:" + engines.coordinates.key(goal) + ":" + z + ":" + engines.coordinates.key(root) + ":" + maxLen + ":" + engines.workScheduler.tileListKey(planned) + ":" + engines.workScheduler.tileListKey(queue) + ":" + engines.workScheduler.tileListKey(forbidden) + ":" + a.flags + ":" + a.object + ":" + a.railings);
        if (w.done)return w.value;
        function done(v){
            w.done = true;
            w.value = v;
            return v;
        }
        var queueRoute = !!(a.flags & 1);
        if (!queueRoute && reusableExit(goal, z, planned, queue, forbidden, root))return done([]);
        if (!w.todo && (maxLen < 1 || !engines.pathGeometry.pathSpace(goal, z, queueRoute) || engines.coordinates.contains(forbidden, goal) || engines.coordinates.contains(planned, goal) || queue.some(function(q){
            return engines.coordinates.dist(goal, q) <= 1;
        })))return done(null);
        if (!w.todo){
            w.todo = [[goal]];
            w.seen = {};
            w.head = 0;
            w.seen[engines.coordinates.key(goal)] = true;
        }
        var todo = w.todo, seen = w.seen;
        while (w.head < todo.length && w.head < 120){
            engines.workScheduler.workCheck();
            var chain = todo[w.head], cur = chain[chain.length - 1], adj = [];
            for (var d = 0; d < 4; d++){
                var n = engines.coordinates.add(cur, d);
                if (engines.pathGeometry.normal(n, z) || engines.coordinates.contains(planned, n))adj.push(n);
            }
            if (adj.length){
                if (adj.length !== 1){
                    w.head++;
                    continue;
                }
                // Reuse only the root's actual component or a trunk laid in this project.
                if (!engines.coordinates.contains(planned, adj[0]) && !engines.coordinates.same(adj[0], root) && !connected(root, adj[0], z)){
                    w.head++;
                    continue;
                }
                var prev = adj[0], used = planned.concat(queue), steps = [], ok = true;
                for (var i = chain.length - 1; i >= 0; i--){
                    var p = chain[i];
                    if (!engines.pathGeometry.safePath(p, z, prev, used, !queueRoute)){
                        ok = false;
                        break;
                    }
                    steps.push({p:p, prev:prev, d:engines.coordinates.direction(prev, p), m:a});
                    used.push(p);
                    prev = p;
                }
                if (ok)return done(steps);
                w.head++;
                continue;
            }
            if (chain.length >= maxLen){
                w.head++;
                continue;
            }
            for (var d = 0; d < 4; d++){
                var n = engines.coordinates.add(cur, d), k = engines.coordinates.key(n);
                if (seen[k] || !engines.pathGeometry.pathSpace(n, z, queueRoute) || engines.coordinates.contains(forbidden, n) || engines.coordinates.contains(planned, n) || queue.some(function(q){
                    return engines.coordinates.dist(n, q) <= 1;
                }))continue;
                // Avoid accidental connection to a different ride's access or to extra paths.
                if (engines.config.DIRS.some(function(_, j){
                    var t = engines.coordinates.add(n, j);
                    return engines.mapSurvey.elements(t.x, t.y).some(function(e){
                        return e.type === 'entrance' && Math.abs(e.baseZ - z) < 16;
                    });
                }))continue;
                seen[k] = true;
                todo.push(chain.concat([n]));
            }
            w.head++;
        }
        return done(null);
    }

    function connected(a, b, z){
        if (engines.coordinates.same(a, b))return true;
        var k = engines.coordinates.key(a) + ':' + z, goal = engines.coordinates.key(b) + ':' + z;
        var w = connectionCache[k];
        if (!w){
            var start = engines.pathGeometry.pathElement(a, z);
            w = connectionCache[k] = {todo:start ? [{p:a, e:pathSnapshot(start)}]:[], seen:{}, head:0};
            w.seen[k] = true;
        }
        if (w.seen[goal])return true;
        while (w.head < w.todo.length && w.head < 4096){
            engines.workScheduler.workCheck();
            var n = w.todo[w.head++];
            for (var d = 0; d < 4; d++){
                var q = engines.coordinates.add(n.p, d), h = engines.entranceSeed.edgeHeight(n.e, d);
                if (h === null || !(n.e.edges & (1 << d)))continue;
                var paths = engines.mapSurvey.elements(q.x, q.y).filter(function(e){
                    return e.type === 'footpath' && !e.isQueue && !e.isGhost && (e.edges & (1 << engines.coordinates.rev(d))) && engines.entranceSeed.edgeHeight(e, engines.coordinates.rev(d)) === h;
                });
                for (var i = 0; i < paths.length; i++){
                    var e = paths[i], id = engines.coordinates.key(q) + ':' + e.baseZ;
                    if (w.seen[id])continue;
                    w.seen[id] = true;
                    w.todo.push({p:q, e:pathSnapshot(e)});
                }
            }
            if (w.seen[goal])return true;
        }
        return false;
    }

    function pathSnapshot(e){
        return {baseZ:e.baseZ, slopeDirection:e.slopeDirection, edges:e.edges, isQueue:e.isQueue, isGhost:e.isGhost};
    }

    // Plan an independent connected entrance/exit pair for every additional station.
    // The existing one-height path planner may not bridge elevated stations: leave
    // such a design unbuilt rather than open an inaccessible transport ride.
    function attachExtraStations(job, design, z, a, profile, root){
        if (!engines.buildVolume.portalSpace(job.en,z,false)||!engines.buildVolume.portalSpace(job.ex,z,true))return null;
        if (!design || !design.stationGroups || design.stationGroups.length <= 1)return job;
        var qm = engines.pathGeometry.materials(a);
        if (!qm)return null;
        var portals = [{station:0, en:job.en, ex:job.ex, entranceDir:job.entranceDir, exitDir:job.exitDir, queue:job.queue, exit:job.exit}];
        var paths = job.paths.slice(), normalTiles = paths.filter(function(t){
            return !t.queue;
        }).map(function(t){
            return t.p;
        }), queues = paths.filter(function(t){
            return !!t.queue;
        }).map(function(t){
            return t.p;
        }), forbidden = job.footprint.concat([job.en, job.ex]);
        for (var g = 1; g < design.stationGroups.length; g++){
            var group = design.stationGroups[g], ports = [];
            group.ports.forEach(function(t){
                if (t.z !== 0)return;
                var at = engines.coordinates.translated(job.origin, engines.coordinates.rotate(t, job.dir));
                [1, 3].forEach(function(side){
                    var dir = (t.dir + job.dir + side) % 4, portal = engines.coordinates.add(at, dir), pad = engines.coordinates.add(portal, dir);
                    if (engines.buildVolume.portalSpace(portal, z, true) && engines.pathGeometry.empty(pad, z) && !engines.coordinates.contains(forbidden, portal) && !engines.coordinates.contains(forbidden, pad) && !engines.coordinates.contains(normalTiles, portal) && !engines.coordinates.contains(normalTiles, pad) && !engines.coordinates.contains(queues, portal) && !engines.coordinates.contains(queues, pad))ports.push({p:portal, pad:pad, inward:engines.coordinates.rev(dir)});
                });
            });
            var added = null;
            for (var i = 0; i < ports.length && !added; i++)for (var j = 0; j < ports.length && !added; j++){
                if (i === j)continue;
                var e = ports[i], x = ports[j];
                if(!engines.buildVolume.portalSpace(e.p,z,false)||!engines.buildVolume.portalSpace(x.p,z,true))continue;
                if (engines.coordinates.dist(e.p, x.p) <= 1 || engines.coordinates.dist(e.pad, x.pad) <= 1 || engines.coordinates.dist(e.p, x.pad) <= 1 || engines.coordinates.dist(x.p, e.pad) <= 1)continue;
                var blocked = forbidden.concat([e.p, x.p, e.pad]), remaining = profile.cap - paths.length;
                var exSteps = exitRoute(x.pad, z, a, normalTiles, queues, blocked, Math.min(14, remaining - 1), root);
                if (!exSteps)continue;
                var normal2 = normalTiles.concat(exSteps.map(function(t){
                    return t.p;
                }));
                var qSteps = exitRoute(e.pad, z, qm, normal2, queues, forbidden.concat([e.p, x.p]), Math.min(14, remaining - exSteps.length), root);
                if (!qSteps || !qSteps.length)continue;
                qSteps = qSteps.map(function(t){
                    return Object.assign({}, t, {queue:true});
                });
                added = {station:g, en:e.p, ex:x.p, entranceDir:e.inward, exitDir:x.inward, queue:e.pad, exit:x.pad};
                paths = paths.concat(exSteps, qSteps);
                normalTiles = normal2;
                queues = queues.concat(qSteps.map(function(t){
                    return t.p;
                }));
                forbidden = forbidden.concat([e.p, x.p]);
            }
            if (!added)return null;
            portals.push(added);
        }
        job.paths = paths;
        job.portals = portals;
        return job;
    }

    registerInitializer(235, function () {
        accessReplan = null;
    });

    registerInitializer(376, function () {
        connectionCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get accessReplan() { return accessReplan; },
        set accessReplan(value) { accessReplan = value; },
        attachExtraStations: attachExtraStations,
        connected: connected,
        get connectionCache() { return connectionCache; },
        set connectionCache(value) { connectionCache = value; },
        exitRoute: exitRoute,
        queueTarget: queueTarget,
        reusableExit: reusableExit,
        sceneryObject: sceneryObject
    });
}
