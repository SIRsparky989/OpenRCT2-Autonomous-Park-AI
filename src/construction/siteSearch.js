/*
 * Autonomous Park AI v0.22.0 – construction/siteSearch
 * Owns site search responsibilities.
 * Explicit dependencies: buildVolume, catalogAudit, coordinates, designCache, parkState, pathGeometry, rideAccess, trackGeometry, verification, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createSiteSearchMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function compactNeeded(root){
        return state.noSiteRounds >= 1 || state.spaceMisses >= 1 || state.rideDryRounds >= 2 || root && Number.isFinite(root.roomScore) && root.roomScore <= 8;
    }

    function compactSites(kind, anchor, d, a, profile, root, trunk){
        if (!kind.flat)return sitesLength(kind, anchor, d, a, profile, root, trunk, 1, d, true);
        // Try the same demand-led lengths on every fast/compact route, with
        // alternate entrance directions; only then fall back to one tile.
        var order=[d,(d+1)%4,(d+3)%4],wanted=Math.max(1,Math.min(profile.cap-trunk.length-1,engines.rideAccess.queueTarget(kind,park.guests||0)));
        var lengths=[];
        for(var l=wanted;l>=1;l--)lengths.push(l);
        for(var n=0;n<lengths.length;n++)for(var i=0;i<order.length;i++){
            // Keep the cooperatively memoised search from replaying a costly prefix.
            var jobs=sitesLength(kind,anchor,d,a,profile,root,trunk,lengths[n],order[i],true);
            if(jobs.length)return jobs;
        }
        return [];
    }

    function sites(kind, anchor, d, a, profile, root, trunk){
        if(!kind.flat)return sitesLength(kind,anchor,d,a,profile,root,trunk,1);
        // Long exit routes remain available before the compact fallback.
        var wanted=Math.max(1,Math.min(profile.cap-trunk.length-1,engines.rideAccess.queueTarget(kind,park.guests||0)));
        for(var n=wanted;n>=2;n--){
            var jobs=sitesLength(kind,anchor,d,a,profile,root,trunk,n);
            if(jobs.length)return jobs;
        }
        return compactSites(kind,anchor,d,a,profile,root,trunk);
    }

    function sitesLength(kind, anchor, d, a, profile, root, trunk, qlen, entryDir, compact, fixed, firstFit){
        if (entryDir === undefined)entryDir = d;
        var z = a.z, scope = 'site:' + kind.type + ':' + kind.piece + ':' + entryDir + ':' + !!compact + ':' + (engines.designCache.activeDesign ? engines.designCache.activeDesign.signature:'') + ':' + engines.coordinates.key(anchor) + ':' + d + ':' + z + ':' + engines.coordinates.key(root) + ':' + qlen + ':' + engines.workScheduler.tileListKey(trunk.map(function(t){
            return t.p;
        })) + (fixed ? ':fixed:' + engines.coordinates.key(fixed.origin) + ':' + fixed.dir:'') + (firstFit?':first':''), w = engines.workScheduler.workCell(scope), jobs = w.jobs || (w.jobs = []), planned = trunk.map(function(t){
            return t.p;
        }), cap = profile.cap;
        if (w.done)return w.value;
        function reject(reason){
            if(kind.cat==='rollercoaster'){
                var reasons=w.rejects||(w.rejects={});reasons[reason]=(reasons[reason]||0)+1;
            }
        }
        function done(){
            w.done = true;
            if(kind.cat==='rollercoaster'){
                var design=engines.designCache.activeDesign;
                engines.catalogAudit.probe(kind,design&&design.library?'prebuilt':'own',w.rejects||{},jobs.length>0);
            }
            return w.value = jobs.filter(function(site){return !engines.districtStrategy.conflict(kind,site,z);});
        }
        if (!kind.flat){
            var p = engines.coordinates.add(anchor, d);
            var shop={origin:p, dir:engines.coordinates.rev(d), paths:trunk.slice(), preCount:trunk.length, footprint:[p], anchor:root, face:anchor, faceDir:d};
            if (engines.buildVolume.shopFootFree(p,z,kind)&&!engines.spatialFailures.rememberedFlatSupport(kind,shop,z)){if(!engines.districtStrategy.conflict(kind,shop,z))jobs.push(shop);}
            return done();
        }
        var qm = engines.pathGeometry.materials(a);
        if (!qm || trunk.length + qlen > cap){reject('queue materials / path budget');return done();}
        var qsteps = [], qtiles = [], prev = anchor;
        for (var qi = 1; qi <= qlen; qi++){
            var qp = engines.coordinates.add(anchor, d, qi);
            if (!engines.pathGeometry.safePath(qp, z, prev, planned.concat(qtiles))){reject('queue path geometry');return done();}
            qsteps.push({p:qp, prev:prev, d:d, m:qm, queue:true});
            qtiles.push(qp);
            prev = qp;
        }
        var queue = prev, en = engines.coordinates.add(queue, entryDir), track = engines.coordinates.add(en, entryDir);
        if (!engines.buildVolume.portalSpace(en, z, true) || engines.coordinates.contains(planned, en) || engines.coordinates.contains(qtiles, en)){reject('entrance height / access footprint');return done();}
        var vv = engines.coordinates.variants(kind.piece, entryDir);
        for (var i = w.i || 0; i < vv.length; i++){
            w.i = i;
            var vw = engines.workScheduler.workCell(scope + ":v:" + i);
            var v = vv[i];
            if (fixed && (v.dir !== fixed.dir || !engines.coordinates.same(engines.coordinates.translated(track, v.origin), fixed.origin))){
                w.i = i + 1;
                continue;
            }
            var fullFoot = vw.fullFoot || (vw.fullFoot = v.foot.map(function(f){
                var p = engines.coordinates.translated(track, f);
                p.z = f.z || 0;
                return p;
            })), footprint = kind.tracked ? fullFoot.filter(function(p){
                return p.z < 64 && p.z + 48 > 0;
            }):fullFoot;
            if (kind.tracked && engines.designCache.activeDesign && engines.designCache.activeDesign.nativeImport){
                if (!v.nativeMask){
                    var mask = {};
                    engines.designCache.activeDesign.steps.forEach(function(t){
                        t.parts.forEach(function(f){
                            if (f.z < 64 && f.z + 96 > 0){
                                var p = engines.coordinates.translated(v.origin, engines.coordinates.rotate(f, v.dir));
                                mask[engines.coordinates.key(p)] = p;
                            }
                        });
                    });
                    v.nativeMask = Object.keys(mask).map(function(k){
                        return mask[k];
                    });
                }
                footprint = v.nativeMask.map(function(p){
                    return engines.coordinates.translated(track, p);
                });
            }
            if (!vw.checked){
                if (engines.rideAccess.accessReplan){
                    if (!engines.coordinates.same(engines.coordinates.translated(track, v.origin), engines.rideAccess.accessReplan.origin) || v.dir !== engines.rideAccess.accessReplan.dir || !engines.verification.ownTrack(track, z, engines.rideAccess.accessReplan.id)){
                        w.i = i + 1;
                        continue;
                    }
                }
                else if(kind.tracked){
                    if(!(engines.buildVolume.waterOnlyTrack(kind)?engines.buildVolume.boatPartFree(track,z,-1):engines.buildVolume.stationSpace(track,z))){
                        reject('station volume / rights');w.i=i+1;continue;
                    }
                    if(!engines.trackGeometry.designFits(engines.designCache.activeDesign,engines.coordinates.translated(track,v.origin),v.dir,z,kind)){
                        reject('3D track volume / terrain / native capability');w.i=i+1;continue;
                    }
                }else if(!footprint.every(function(p){return engines.buildVolume.rideFootFree(p,z,kind);})||engines.spatialFailures.rememberedFlatSupport(kind,{origin:engines.coordinates.translated(track,v.origin),dir:v.dir,footprint:footprint},z)){
                    reject('ride footprint');w.i=i+1;continue;
                }
                if (!footprint.every(function(p){
                    return !engines.coordinates.contains(planned, p) && !engines.coordinates.contains(qtiles, p) && !engines.coordinates.same(p, en);
                })){
                    reject('track footprint overlaps planned access');
                    w.i = i + 1;
                    continue;
                }
                vw.checked = true;
            }
            for (var j = vw.j || 0; j < v.ports.length; j++){
                vw.j = j;
                engines.workScheduler.workCell(scope + ":v:" + i + ":port:" + j);
                var port = v.ports[j], t = engines.coordinates.translated(track, port), ex = engines.coordinates.add(t, engines.coordinates.rev(port.inward)), exit = engines.coordinates.add(ex, engines.coordinates.rev(port.inward));
                // Adjacent same-side access ports (e.g. inverter ship) need a normal exit pad
                // and a queue next to it. Make the exit pad the sole normal connection of the queue.
                // Swap the primary access roles; the normal pad still has exactly one trunk connection.
                if (qlen === 1 && entryDir === d && port.inward === d && engines.coordinates.dist(queue, exit) === 1 && engines.coordinates.dist(en, ex) === 1 && engines.buildVolume.portalSpace(ex, z, true) && engines.buildVolume.portalSpace(en,z,false) && !engines.coordinates.contains(footprint, ex) && !engines.coordinates.contains(footprint, exit) && !engines.coordinates.contains(planned, ex) && engines.pathGeometry.safePath(exit, z, queue, planned.concat([queue]))){
                    var job = engines.rideAccess.attachExtraStations({origin:engines.coordinates.translated(track, v.origin), dir:v.dir, paths:trunk.concat([{p:queue, prev:anchor, d:d, m:a}, {p:exit, prev:queue, d:engines.coordinates.direction(queue, exit), m:qm, queue:true}]), preCount:trunk.length, footprint:footprint, anchor:root, en:ex, ex:en, entranceDir:d, exitDir:d, queue:exit, exit:queue, faceDir:d, compact:!!compact}, kind.tracked ? engines.designCache.activeDesign:null, z, a, profile, root);
                    if (job&&!engines.districtStrategy.conflict(kind,job,z)){
                        jobs.push(job);
                        break;
                    }
                }
                if (engines.coordinates.same(ex, en) || engines.coordinates.same(ex, queue) || engines.coordinates.same(exit, en) || engines.coordinates.contains(planned, ex) || engines.coordinates.contains(qtiles, ex) || engines.coordinates.contains(footprint, ex) || engines.coordinates.contains(footprint, exit) || !engines.buildVolume.portalSpace(en, z, true) || !engines.buildVolume.portalSpace(ex, z, false)){
                    reject('exit portal / footprint overlap');
                    vw.j = j + 1;
                    continue;
                }
                var blocked = footprint.concat([en, ex]), reuse = engines.rideAccess.reusableExit(exit, z, planned, qtiles, blocked, root);
                if (!reuse && (engines.coordinates.dist(queue, ex) === 1 || engines.coordinates.dist(exit, en) === 1)){
                    reject('exit adjacent to queue');
                    vw.j = j + 1;
                    continue;
                }
                var exitSteps = reuse ? []:engines.rideAccess.exitRoute(exit, z, a, planned, qtiles, blocked, Math.min(compact ? 4:10, cap - trunk.length - qlen), root);
                if (!exitSteps){
                    reject('no connected exit route');
                    vw.j = j + 1;
                    continue;
                }
                var job = engines.rideAccess.attachExtraStations({origin:engines.coordinates.translated(track, v.origin), dir:v.dir, paths:trunk.concat(qsteps, exitSteps), preCount:trunk.length, footprint:footprint, anchor:root, en:en, ex:ex, entranceDir:entryDir, exitDir:port.inward, queue:queue, exit:exit, faceDir:entryDir, compact:!!compact, reusedExit:reuse}, kind.tracked ? engines.designCache.activeDesign:null, z, a, profile, root);
                if (job&&!engines.districtStrategy.conflict(kind,job,z)){
                    jobs.push(job);
                    break;
                }
                reject('extra station access');
                vw.j = j + 1;
            }
            // Bound work on mobile; retain a few different rotations/footprints.
            w.i = i + 1;
            if (jobs.length >= (firstFit?1:3))break;
        }
        return done();
    }

    function siteTasks(root, a, profile, expand, compact){
        var tasks = [], d, i;
        for (d = 0; d < 4; d++)tasks.push({anchor:root, d:d, trunk:[]});
        var max = expand ? Math.min(24,Math.max([3,5,8][state.profile],Math.floor(profile.cap/4),2+Math.floor(state.spaceMisses/2))):2;
        for (d = 0; d < 4; d++){
            var trunk = [], prev = root;
            for (i = 1; i <= max && i < profile.cap; i++){
                var p = engines.coordinates.add(root, d, i);
                if (!engines.pathGeometry.safePath(p, a.z, prev, trunk.map(function(t){
                    return t.p;
                }), true))break;
                trunk.push({p:p, prev:prev, d:d, m:a});
                prev = p;
                if (i !== 1 && i !== max && i % 2 !== 0)continue;
                for (var turn = 0; turn < 4; turn++)if (turn !== engines.coordinates.rev(d))tasks.push({anchor:p, d:turn, trunk:trunk.slice()});
            }
        }
        if (compact && tasks.length > 8){
            var extension = tasks.slice(4), off = (state.cycles * 4) % extension.length, take = Math.min(12, 4 + Math.floor(state.noSiteRounds / 2) * 2);
            // Try a long open trunk in each direction as well as rotating short links.
            var chosen = [], dirs = {};
            (compactNeeded(root) ? extension:extension.slice().reverse()).forEach(function(t){
                var d = t.trunk[0].d;
                if (!dirs[d]){
                    dirs[d] = true;
                    chosen.push(t);
                }
            });
            extension = chosen.concat(extension.slice(off).concat(extension.slice(0, off)).filter(function(t){
                return chosen.indexOf(t) < 0;
            }));
            return tasks.slice(0, 4).concat(extension.slice(0, take));
        }
        return tasks;
    }

    function expandedSites(kind, root, a, profile, expand){
        var out = [], d, i;
        for (d = 0; d < 4; d++)out = out.concat(sites(kind, root, d, a, profile, root, []));
        var max = expand ? Math.min(24,Math.max([3,5,8][state.profile],Math.floor(profile.cap/4),2+Math.floor(state.spaceMisses/2))):2;
        for (d = 0; d < 4; d++){
            var trunk = [], prev = root;
            for (i = 1; i <= max && i < profile.cap; i++){
                var p = engines.coordinates.add(root, d, i);
                if (!engines.pathGeometry.safePath(p, a.z, prev, trunk.map(function(t){
                    return t.p;
                }), true))break;
                trunk.push({p:p, prev:prev, d:d, m:a});
                prev = p;
                if (i !== 1 && i !== max && i % 2 !== 0)continue;
                for (var turn = 0; turn < 4; turn++)if (turn !== engines.coordinates.rev(d))out = out.concat(sites(kind, p, turn, a, profile, root, trunk));
            }
        }
        return out;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        compactSites: compactSites,
        expandedSites: expandedSites,
        sites: sites,
        sitesLength: sitesLength,
        siteTasks: siteTasks
    });
}
