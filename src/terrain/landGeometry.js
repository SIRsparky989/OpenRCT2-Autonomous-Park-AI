/*
 * Autonomous Park AI v0.22.0 – terrain/landGeometry
 * Owns land geometry responsibilities.
 * Explicit dependencies: buildPriority, buildVolume, clearance, config, constructionCosts, coordinates, designShortlist, mapSurvey, pathGeometry, rideAccess, rightsPolicy, trackLibrary, verification, workScheduler, zoneSurvey
 * Private variables and functions remain in this motor closure.
 */
function createLandGeometryMotor(engines, registerInitializer) {
    "use strict";

    // Project-led park boundary expansion. Existing owned land and ordinary path/
    // terrain expansion always get first refusal. This planner never writes the map.
    function landScarcity(roots){
        var w = engines.workScheduler.workCell('land-scarcity'), seen = w.seen || (w.seen = {}), owned = w.owned || 0, free = w.free || 0;
        var sample = roots.slice(0, 6);
        for (var i = w.i || 0; i < sample.length; i++){
            for (var j = w.j || 0; j < 49; j++){
                w.i = i;
                w.j = j;
                engines.workScheduler.workCheck();
                var root = sample[i], p = {x:root.x + (Math.floor(j / 7) - 3) * 2, y:root.y + (j % 7 - 3) * 2}, k = engines.coordinates.key(p);
                if (!seen[k]){
                    seen[k] = true;
                    var es = engines.mapSurvey.rawElements(p.x, p.y), g = engines.mapSurvey.surface(es);
                    if (g && g.hasOwnership){
                        owned++;
                        if (g.waterHeight > 0 ? engines.buildVolume.districtSpace(p, Math.max(root.z, Math.ceil(g.waterHeight / 16) * 16)):Math.abs(g.baseZ - root.z) <= 32 && es.every(function(e){
                            return e.type === 'surface' || engines.clearance.clearableTree(e, g);
                        }))free++;
                    }
                }
                w.owned = owned;
                w.free = free;
                w.j = j + 1;
            }
            w.j = 0;
            w.i = i + 1;
        }
        // Count potentially clearable scenery as room, rather than buying more land just because trees exist.
        return {owned:owned, free:free, scarce:owned >= 3 && free / owned <= .35};
    }

    function otherOwnedRoom(){
        var w = engines.workScheduler.workCell('land-other-room'), zones = w.zones || (w.zones = Object.keys(engines.zoneSurvey.globalZones).map(function(k){
            return engines.zoneSurvey.globalZones[k];
        }).filter(function(a){
            return a.room >= 48;
        }).sort(function(a, b){
            return b.room - a.room;
        }).slice(0, 3));
        for (var i = w.i || 0; i < zones.length; i++){
            var a = zones[i], free = w.free || 0;
            w.i = i;
            for (var j = w.j || 0; j < 25; j++){
                w.j = j;
                engines.workScheduler.workCheck();
                var p = {x:a.p.x + (Math.floor(j / 5) - 2) * 2, y:a.p.y + (j % 5 - 2) * 2}, es = engines.mapSurvey.rawElements(p.x, p.y), g = engines.mapSurvey.surface(es);
                if (g && g.hasOwnership && (engines.buildVolume.growthDistrictSpace(p, a.z, true) || !g.waterHeight && Math.abs(g.baseZ - a.z) <= 32 && es.every(function(e){
                    return e.type === 'surface' || engines.clearance.clearableTree(e, g);
                })))free++;
                w.free = free;
                w.j = j + 1;
            }
            if (free >= 18)return true;
            w.i = i + 1;
            w.j = w.free = 0;
        }
        return false;
    }

    function landCosts(setting){
        return setting === 0 ? park.landPrice:park.constructionRightsPrice;
    }

    function landStepArgs(t){
        return {x1:t.p.x * 32, y1:t.p.y * 32, x2:t.p.x * 32, y2:t.p.y * 32, setting:t.setting};
    }

    function landQuoteLimit(budget, buildCost, profile, scarcity, misses){
        if(budget===Infinity)return Infinity;
        // Only the actual remaining project budget limits acquisition.
        return Math.max(0,budget-buildCost);
    }

    function purchaseFootprint(item, site, z, scope, route){
        route=route||[];
        var w = engines.workScheduler.workCell('land-footprint:' + scope), points = w.points || (w.points = {}), invalid = false;
        if (w.done)return w.value;
        function note(p, h, full, height){
            var g = engines.mapSurvey.surface(engines.mapSurvey.rawElements(p.x, p.y));
            if (!g){
                invalid = true;
                return;
            }
            var setting = engines.rightsPolicy.requirement(g,h,height||48,full,engines.mapSurvey.previewSetting(p,g)>=0);
            if(setting===-2)return;
            if(setting<0){invalid=true;return;}
            var key=engines.coordinates.key(p), old=points[key];
            if(!old||setting===0)points[key]={p:{x:p.x,y:p.y},setting:setting};
        }
        if (!w.access){
            route.forEach(function(t){note(t.p,t.z,!!t.terrain||!!(t.trees&&t.trees.length),t.sd===null?32:48);});
            site.paths.forEach(function(t){
                note(t.p, z, !!t.queue,32);
            });
            if (site.en){
                note(site.en, z, true);
                note(site.ex, z, true);
            }
            (site.portals || []).forEach(function(t){
                note(t.en, z, true);
                note(t.ex, z, true);
            });
            if (!item.kind.tracked)site.footprint.forEach(function(p){
                note(p, z, true);
            });
            if (invalid){
                w.done = true;
                return w.value = null;
            }
            w.access = true;
        }
        if (item.design){
            for (var i = w.i || 0; i < item.design.steps.length; i++){
                w.i = i;
                engines.workScheduler.workCheck();
                var t = item.design.steps[i];
                engines.verification.stepParts(site, t).forEach(function(f){
                    note(f.p, z + f.z, engines.trackLibrary.stationPiece(t.type) || engines.buildVolume.waterOnlyTrack(item.kind));
                });
                if (invalid){
                    w.done = true;
                    return w.value = null;
                }
                w.i = i + 1;
            }
        }
        var list = Object.keys(points).map(function(k){
            return points[k];
        });
        // Each acquired parcel must adjoin owned land or the exact connected
        // access chain of this project. A lawful bridge over construction rights
        // can connect a parcel across a road/water even without touching owned land.
        // Never seed arbitrary distant land from track-only construction rights.
        var connectedLand = {}, queue = [], accessTiles = {};
        // Prevalidated ramp corridor is an exact connected route, including the landing.
        route.forEach(function(t){accessTiles[engines.coordinates.key(t.p)]=true;});
        if (site.anchor && (accessTiles[engines.coordinates.key(site.anchor)] || engines.mapSurvey.flatPath(engines.mapSurvey.rawElements(site.anchor.x, site.anchor.y), true, z))){
            accessTiles[engines.coordinates.key(site.anchor)] = true;
            site.paths.forEach(function(t){
                if (engines.coordinates.dist(t.p, t.prev) === 1 && (accessTiles[engines.coordinates.key(t.prev)] || engines.pathGeometry.normal(t.prev, z) && engines.rideAccess.connected(site.anchor, t.prev, z)) && engines.pathGeometry.pathSpace(t.p, z, !!t.queue))accessTiles[engines.coordinates.key(t.p)] = true;
            });
        }
        list.forEach(function(t){
            if (t.setting === 0 && (accessTiles[engines.coordinates.key(t.p)] || engines.config.DIRS.some(function(_, d){
                var q = engines.coordinates.add(t.p, d), g = engines.mapSurvey.surface(engines.mapSurvey.rawElements(q.x, q.y));
                return accessTiles[engines.coordinates.key(q)] || g && g.hasOwnership;
            }))){
                connectedLand[engines.coordinates.key(t.p)] = true;
                queue.push(t.p);
            }
        });
        for (var j = 0; j < queue.length; j++)for (var d = 0; d < 4; d++){
            var q = engines.coordinates.add(queue[j], d), k = engines.coordinates.key(q);
            if (!connectedLand[k] && points[k] && points[k].setting === 0){
                connectedLand[k] = true;
                queue.push(q);
            }
        }
        if (list.some(function(t){
            return t.setting === 0 && !connectedLand[engines.coordinates.key(t.p)];
        })){
            w.done = true;
            return w.value = null;
        }
        w.done = true;
        return w.value = list.sort(function(a,b){return a.setting-b.setting;});
    }

    function landChoices(items, budget, tight){
        var eligible = items.filter(function(a){
            return a.kind.flat && engines.constructionCosts.estimate(a.kind, a.design) <= budget;
        }).sort(engines.buildPriority.compareBuild);
        return tight ? engines.designShortlist.compactChoices(eligible).concat(eligible).filter(function(a, i, arr){
            return arr.indexOf(a) === i;
        }).slice(0, 4):eligible.slice(0, 4);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        landChoices: landChoices,
        landCosts: landCosts,
        landQuoteLimit: landQuoteLimit,
        landScarcity: landScarcity,
        landStepArgs: landStepArgs,
        otherOwnedRoom: otherOwnedRoom,
        purchaseFootprint: purchaseFootprint
    });
}
