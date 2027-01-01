/*
 * Autonomous Park AI v0.22.0 – observation/spaceAtlas
 * Owns space atlas responsibilities.
 * Explicit dependencies: adaptiveQueue, buildVolume, constructionSpace, coordinates, mapSurvey, networkExpansion, parkState, pathGeometry, rideAccess, spatialAwareness, terrainDesign, trackGeometry
 * Private variables and functions remain in this motor closure.
 */
function createSpaceAtlasMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var spaceAtlas;

    function atlasSector(p){
        return Math.floor(p.x / 8) + ',' + Math.floor(p.y / 8);
    }

    function atlasObserve(p, es){
        if (!engines.mapSurvey.inside(p.x, p.y))return;
        engines.networkExpansion.observe(p,es);
        var id = atlasSector(p), b = spaceAtlas.sectors[id], g = engines.mapSurvey.surface(es), k = engines.coordinates.key(p);
        var forSale=engines.rightsPolicy.offered(g,0),rightsSale=engines.rightsPolicy.offered(g,1);
        // Atlas observations from the normal map and its own sweep only.
        if(!engines.mapSurvey.landPreview)engines.acquisitionAvailability.observe(p,g);
        if (!g || !g.hasOwnership && !g.hasConstructionRights && !forSale && !rightsSale){
            if (b){delete b.cells[k];if(b.saleCells)delete b.saleCells[k];}
            return;
        }
        if (!b){
            if (spaceAtlas.order.length >= 1024)delete spaceAtlas.sectors[spaceAtlas.order.shift()];
            b = spaceAtlas.sectors[id] = {id:id, cells:{},saleCells:{}};
            spaceAtlas.order.push(id);
        }
        if(!b.saleCells)b.saleCells={};
        if(g.hasOwnership||g.hasConstructionRights)b.cells[k]=engines.spatialAwareness.observe(p,es);
        else delete b.cells[k];
        if(forSale||rightsSale){
            var fake={type:"surface",baseZ:g.baseZ,clearanceZ:g.clearanceZ,slope:g.slope,waterHeight:g.waterHeight,hasOwnership:forSale,hasConstructionRights:true};
            var opportunity=engines.spatialAwareness.observe(p,es.map(function(e){return e===g?fake:e;}));
            if(opportunity){opportunity.sale=true;opportunity.landOffered=forSale;b.saleCells[k]=opportunity;}
        }else delete b.saleCells[k];
    }

    function atlasVolume(c,z,height,access,limited){
        return engines.constructionSpace.volume(c,z,height,access,limited,false);
    }

    function pumpSpaceAtlas(limit){
        if(engines.mapSurvey.landPreview)return;
        var total = map.size.x * map.size.y, started = Date.now();
        for (var i = 0; i < limit && total && (i === 0 || Date.now() - started < 2); i++){
            var n = spaceAtlas.cursor++, p = {x:n % map.size.x, y:Math.floor(n / map.size.x)};
            atlasObserve(p, engines.mapSurvey.rawElements(p.x, p.y));
            spaceAtlas.surveyed++;
            if (spaceAtlas.cursor >= total){
                spaceAtlas.cursor = 0;
                spaceAtlas.passes++;
                engines.acquisitionAvailability.sweepCompleted();
            }
        }
    }

    // Index access roots by sector; choose sectors before selecting a coaster.
    // A rotating subset prevents a large entrance region monopolising the pass.
    function atlasDistricts(roots, cycle){
        var by = {}, ids = spaceAtlas.order, seen = {}, out = [], rootIds = [], limited = park.getFlag('forbidHighConstruction');
        roots.forEach(function(r){
            var id = atlasSector(r);
            if (!by[id]){
                by[id] = [];
                rootIds.push(id);
            }
            if (by[id].length < 24)by[id].push(r);
        });
        if (!ids.length || !roots.length)return out;
        var pick = [], off = (Math.max(0, cycle - 1) * 11) % ids.length;
        function addId(id){
            if (!seen[id] && spaceAtlas.sectors[id]){
                seen[id] = true;
                pick.push(id);
            }
        }
        // Sample distant surveyed sectors first, then ensure occupied path
        // districts are also covered even during the first partial map sweep.
        for (var i = 0; i < Math.min(18, ids.length); i++)addId(ids[(off + i) % ids.length]);
        for (var j = 0; j < Math.min(3, rootIds.length); j++){
            var v = rootIds[(cycle + j) % rootIds.length].split(',').map(Number);
            for (var dx = - 1; dx <= 1; dx++)for (var dy = - 1; dy <= 1; dy++)addId((v[0] + dx) + ',' + (v[1] + dy));
        }
        pick.forEach(function(id){
            var v = id.split(',').map(Number), near = [], b = spaceAtlas.sectors[id], cells = Object.keys(b.cells), mid = {x:v[0] * 8 + 3, y:v[1] * 8 + 3};
            for (var dx = - 2; dx <= 2; dx++)for (var dy = - 2; dy <= 2; dy++){
                var a = by[(v[0] + dx) + ',' + (v[1] + dy)];
                if (a)near = near.concat(a);
            }
            if (!near.length)near = roots.slice();
            if (!cells.length)return;
            near.sort(function(a, b){
                return engines.coordinates.dist(a, mid) - engines.coordinates.dist(b, mid);
            });
            near = near.slice(0, 16);
            var choices = [], start = (cycle * 7) % cells.length, room = 0;
            for (var i = 0; i < Math.min(20, cells.length); i++){
                var c = b.cells[cells[(start + i) % cells.length]], best = null;
                for (var j = 0; j < near.length; j++){
                    var r = near[j], d = engines.coordinates.dist(c, r);
                    if (d < 3 || !atlasVolume(c, r.z, 32, true, limited))continue;
                    var score = 12 - Math.log(1+d) - (Math.abs(c.top - r.z) > 64 ? 2:0), dx = c.x - r.x, dy = c.y - r.y;
                    var ed = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 2:0):(dy > 0 ? 1:3), alternate = Math.abs(dx) >= Math.abs(dy) ? (dy ? dy > 0 ? 1:3:(ed + 1) % 4):(dx ? dx > 0 ? 2:0:(ed + 1) % 4);
                    if (!best || best.score < score)best = {origin:{x:c.x, y:c.y}, root:r, z:r.z, score:score, wet:c.wet, district:id, preferredDir:ed, alternateDir:alternate};
                }
                if (best){
                    room++;
                    choices.push(best);
                }
            }
            choices.sort(function(a, b){
                return b.score - a.score;
            });
            if (choices.length)out.push({id:id, room:room, choices:choices.slice(0, 3)});
        });
        // Prefer useful volume, but guarantee a rotating district shortlist.
        out.sort(function(a, b){
            return b.room - a.room;
        });
        if (out.length > 6){
            var top = out.slice(0, 2), rest = out.slice(2), r = (cycle * 3) % rest.length;
            out = top.concat(rest.slice(r).concat(rest.slice(0, r)).slice(0, 4));
        }
        return out;
    }

    function atlasAccess(pad, profile, ed){
        var z = pad.z, st = pad.origin, en = engines.coordinates.add(st, engines.coordinates.rev(ed)), q = engines.coordinates.add(en, engines.coordinates.rev(ed)), root = pad.root, a = engines.pathGeometry.normal(root, z), id = engines.coordinates.key(st) + ':' + z + ':' + ed;
        if (!a || !engines.buildVolume.stationSpace(st, z) || !engines.buildVolume.portalSpace(en, z, false) || !engines.pathGeometry.pathSpace(q, z, true)){
            delete spaceAtlas.access[id];
            return null;
        }
        var cached = spaceAtlas.access[id];
        if (cached){
            var m = engines.pathGeometry.normal(cached.root, z), prev = cached.root, used = [], valid = !!m;
            for (var i = 0; i < cached.trunk.length && valid; i++){
                var t = cached.trunk[i];
                valid = engines.coordinates.dist(prev, t.p) === 1 && engines.pathGeometry.safePath(t.p, z, prev, used, true);
                used.push(t.p);
                prev = t.p;
            }
            var queueOK=valid;
            for(var k=1;k<=(cached.qlen||1)&&queueOK;k++){
                var qp=engines.coordinates.add(cached.anchor,cached.d,k);
                queueOK=engines.pathGeometry.safePath(qp,z,prev,used);
                used.push(qp);prev=qp;
            }
            if(queueOK&&engines.coordinates.same(prev,q)){
                cached.last = state.placementPass;
                cached.trunk = cached.trunk.map(function(t){
                    return Object.assign({}, t, {m:m});
                });
                return cached;
            }
            delete spaceAtlas.access[id];
        }
        // Walk BACK from the station to public access. Unlike siteTasks this
        // can take several turns around water, tracks, terrain and obstacles.
        var route = engines.rideAccess.exitRoute(q, z, a, [], [], [st, en], Math.max(1,Math.min(48, profile.cap - 2)), root);
        if (!route || !route.length)return null;
        var actualRoot=route[0].prev,queueStep=route[route.length-1],len=1;
        // Reclassify the straight suffix of the planned approach as queue, never
        // existing public tiles. Keep station position and exit direction fixed.
        var desired=engines.adaptiveQueue.initialTarget({tracked:true,cat:'rollercoaster',type:-1},park.guests||0,null);
        while(len<route.length&&len<desired&&route[route.length-len-1].d===queueStep.d)len++;
        var trunk=route.slice(0,route.length-len),anchor=route[route.length-len].prev;
        if(!engines.pathGeometry.normal(actualRoot,z))return null;
        var prev=anchor,planned=trunk.map(function(t){return t.p;});
        for(var i=route.length-len;i<route.length;i++){
            if(!engines.pathGeometry.safePath(route[i].p,z,prev,planned))return null;
            planned.push(route[i].p);prev=route[i].p;
        }
        var access = {root:actualRoot, anchor:anchor, trunk:trunk, z:z, d:queueStep.d, entryDir:ed, qlen:len, origin:st, district:pad.district, reservedAccess:route.map(function(t){
                return t.p;
            }).concat([en]), last:state.placementPass};
        spaceAtlas.access[id] = access;
        var ids = Object.keys(spaceAtlas.access);
        if (ids.length > 64)delete spaceAtlas.access[ids[0]];
        return access;
    }

    function atlasTerrainPlots(access){
        var ns = engines.trackGeometry.nextTrack({x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0}, engines.trackGeometry.macro([1, 1, 1], [], 'station', 0)), out = [];
        if (!ns)return out;
        for (var hand = 0; hand < 2; hand++){
            var plot = Object.assign({}, access, {dir:(access.entryDir + (hand ? 3:1)) % 4, station:3, room:0});
            if (!ns.foot.every(function(f){
                return !!engines.terrainDesign.terrainWorldPart(plot, f, true);
            }))continue;
            // Do not reserve a station on its own newly planned public route.
            if (ns.foot.some(function(f){
                var p = engines.coordinates.translated(plot.origin, engines.coordinates.rotate(f, plot.dir));
                return engines.coordinates.same(p, access.root) || access.trunk.some(function(t){
                    return engines.coordinates.same(t.p, p);
                });
            }))continue;
            plot.space = engines.constructionSpace.opportunity(plot);
            plot.room = plot.space.score;
            out.push(plot);
        }
        return out.sort(function(a, b){
            return b.room - a.room;
        });
    }

    function terrainStationPlots(root, a, cycle, onlyDir){
        if (!a)return [];
        var out = [], z = a.z;
        var ns = engines.trackGeometry.nextTrack({x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0}, engines.trackGeometry.macro([1, 1, 1], [], 'station', 0));
        if (!ns)return [];
        // A queue and entrance determine the actual station position. Explore
        // both directions along the station, corner entries and independent roots.
        for (var dd = 0; dd < 4; dd++){
            var d = (dd + cycle) % 4;
            if (onlyDir !== undefined && d !== onlyDir)continue;
            var queue = [], prev = root;
            for (var ql = 1; ql <= Math.min(7,engines.adaptiveQueue.initialTarget({tracked:true,cat:'rollercoaster',type:-1},park.guests||0,null)); ql++){
                var q = engines.coordinates.add(root, d, ql);
                if (!engines.pathGeometry.safePath(q, z, prev, queue))break;
                queue.push(q);
                prev = q;
            }
            if (!queue.length)continue;
            var lengths = queue.length > 2 ? [queue.length,Math.max(2,Math.floor(queue.length/2)),1]:queue.length===2?[2,1]:[1];
            for (var qi = 0; qi < lengths.length; qi++){
                var qlen = lengths[qi], q = queue[qlen - 1];
                for (var ee = 0; ee < 3; ee++){
                    var ed = ee === 0 ? d:ee === 1 ? (d + 1) % 4:(d + 3) % 4, en = engines.coordinates.add(q, ed), at = engines.coordinates.add(en, ed);
                    if (!engines.buildVolume.portalSpace(en, z, false) || !engines.buildVolume.stationSpace(at, z))continue;
                    for (var hand = 0; hand < 2; hand++){
                        var rot = (ed + (hand ? 3:1)) % 4, plot = {root:root, origin:at, dir:rot, z:z, d:d, entryDir:ed, station:3, qlen:qlen};
                        if (!ns.foot.every(function(f){
                            return !!engines.terrainDesign.terrainWorldPart(plot, f, true);
                        }))continue;
                        // Sample both the departure and lateral room in native coordinates.
                        // Farther reachable track, a change in direction and legal vertical
                        // headroom count more than an arbitrary empty rectangular bounding box.
                        plot.space = engines.constructionSpace.opportunity(plot);
                        plot.room = plot.space.score + (ee === 0 ? 4:0) + qlen * 3;
                        out.push(plot);
                    }
                }
            }
        }
        return onlyDir === undefined ? chooseTerrainPlots(out):out;
    }

    function chooseTerrainPlots(out){
        out.sort(function(a, b){
            return b.room - a.room;
        });
        if (out.length <= 2)return out;
        var second = out.filter(function(p){
            return p.qlen >= 2 && (p.d !== out[0].d || p.dir !== out[0].dir);
        })[0] || out.filter(function(p){
            return p.d !== out[0].d || p.dir !== out[0].dir;
        })[0];
        return second ? [out[0], second]:out.slice(0, 2);
    }

    // Space-first survey. Keep ground, water, elevated and dry underground
    // intervals independently of ride type. Cache hints only: access, each
    // footprint, ownership, clearance and native quotes are checked live.
    registerInitializer(321, function () {
        spaceAtlas = {sectors:{},order:[],cursor:0,passes:0,surveyed:0,access:{}};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        atlasAccess: atlasAccess,
        atlasDistricts: atlasDistricts,
        atlasObserve: atlasObserve,
        atlasTerrainPlots: atlasTerrainPlots,
        chooseTerrainPlots: chooseTerrainPlots,
        pumpSpaceAtlas: pumpSpaceAtlas,
        get spaceAtlas() { return spaceAtlas; },
        set spaceAtlas(value) { spaceAtlas = value; },
        terrainStationPlots: terrainStationPlots
    });
}
