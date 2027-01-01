/*
 * Autonomous Park AI v0.22.0 – terrain/preparationPlanner
 * Owns preparation planner responsibilities.
 * Explicit dependencies: buildPriority, clearance, constructionCosts, coordinates, designCache, growthMemory, importFailures, mapSurvey, nativeObjects, parkState, pathGeometry, rideAccess, siteSearch, trackTerrain, verification, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createPreparationPlannerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Match all sequences of a piece; remove only a verified own piece on an empty closed ride.
    function retreatParts(site, z, id, t){
        var dir = (t.dir + site.dir) % 4, parts = engines.verification.stepParts(site, t), matches = [];
        for (var i = 0; i < parts.length; i++){
            var f = parts[i], es = engines.mapSurvey.elements(f.p.x, f.p.y), found = es.filter(function(e){
                return e.type === 'track' && e.baseZ === z + f.z && e.trackType === t.type && e.direction === dir && !e.isGhost;
            });
            if (found.length !== 1 || found[0].ride !== id || (typeof found[0].sequence === 'number' && found[0].sequence !== i) || (typeof found[0].hasChainLift === 'boolean' && found[0].hasChainLift !== !!t.lift))return null;
            matches.push({p:f.p, e:found[0], z:z + f.z});
        }
        var origin = engines.coordinates.translated(site.origin, engines.coordinates.rotate(t, site.dir));
        // Native trackremove uses the sequence-zero element's position, not the geometric cursor.
        if (!matches.length || !engines.coordinates.same(matches[0].p, origin))return null;
        return {p:origin, z:matches[0].z, dir:dir, type:t.type, matches:matches};
    }

    function prepTile(p, z, trees){
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        if (!engines.mapSurvey.inside(p.x, p.y) || !g || !g.hasOwnership || g.waterHeight || g.parkFences || g.slope & 16)return null;
        var changes = [], deck = z >= engines.clearance.terrainTop(g) && z > g.baseZ, needsLand = !deck && (g.baseZ !== z || g.slope !== 0);
        if (needsLand && Math.abs(g.baseZ - z) > 16)return null;
        if (needsLand && park.getFlag('forbidLandscapeChanges'))return null;
        if (es.length > 1 && park.getFlag('forbidTreeRemoval'))return null;
        if (es.some(function(e){
            return e.type !== 'surface' && (e.type !== 'small_scenery' || !trees(e.object) || e.isGhost || typeof e.quadrant !== 'number' || typeof e.baseZ !== 'number');
        }))return null;
        if (es.length === 1 && !needsLand)return null;
        // Never modify ground next to a ride, entrance, or existing scenery with unknown identity.
        for (var d = 0; d < 4; d++){
            var q = engines.coordinates.add(p, d);
            if (engines.mapSurvey.elements(q.x, q.y).some(function(e){
                return e.type === 'track' || e.type === 'entrance' || e.type === 'wall' || e.type === 'large_scenery';
            }))return null;
        }
        if (!engines.trackTerrain.terrainSafe(p))return null;
        es.forEach(function(e){
            if (e.type === 'small_scenery' && (!deck || e.baseZ < z + 96 && e.clearanceZ > z))changes.push({action:'smallsceneryremove', args:{x:p.x * 32, y:p.y * 32, z:e.baseZ, object:e.object, quadrant:e.quadrant}, p:p, oldZ:g.baseZ, oldSlope:g.slope});
        });
        if (needsLand)changes.push({action:'landsetheight', args:{x:p.x * 32, y:p.y * 32, height:z / 8, style:0}, p:p, oldZ:g.baseZ, oldSlope:g.slope});
        if (!changes.length)return null;
        var ground = {type:'surface', hasOwnership:true, hasConstructionRights:g.hasConstructionRights, slope:needsLand ? 0:g.slope, waterHeight:0, parkFences:0, baseZ:needsLand ? z:g.baseZ};
        var preview = [ground].concat(es.filter(function(e){
            return e.type === 'small_scenery' && !changes.some(function(t){
                return t.action === 'smallsceneryremove' && t.args.object === e.object && t.args.quadrant === e.quadrant && t.args.z === e.baseZ;
            });
        }));
        return {steps:changes, ground:ground, preview:preview};
    }

    function preparationPlan(available, roots, profile, budget){
        // The same native tree classification serves explicit site preparation.
        var trees = engines.growthMemory.growthTreeObject;
        var pw = engines.workScheduler.workCell("prep-main"), best = pw.best || null, considered = 0;
        for (var i = 0; i < Math.min(roots.length, 3); i++){
            var root = roots[i], a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, root.z);
            if (!a)continue;
            var saved = {}, rw = engines.workScheduler.workCell("prep:" + engines.coordinates.key(root) + ":" + a.z), proposed = rw.proposed || (rw.proposed = {}), oldPrefix = engines.workScheduler.planningWork && engines.workScheduler.planningWork.prefix;
            try{
                for (var q = rw.at || 0; q < 289; q++){
                    rw.at = q;
                    engines.workScheduler.workCheck();
                    var x = root.x - 8 + Math.floor(q / 17), y = root.y - 8 + q % 17, p = {x:x, y:y}, k = engines.coordinates.key(p), candidate = prepTile(p, a.z, trees);
                    if (candidate)proposed[k] = candidate;
                    rw.at = q + 1;
                }
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = "prep:" + engines.coordinates.key(root) + ":" + a.z + ":";
                if (!Object.keys(proposed).length)continue;
                considered += Object.keys(proposed).length;
                Object.keys(proposed).forEach(function(k){
                    var xy = k.split(",");
                    saved[k] = engines.mapSurvey.elements( + xy[0], + xy[1]);
                    engines.mapSurvey.tileCache[k] = proposed[k].preview || [proposed[k].ground];
                });
                engines.rideAccess.connectionCache = rw.connections || (rw.connections = {});
                // A bounded shortlist; do not clear a site for a ride unless its entire plan fits.
                for (var j = 0; j < Math.min(available.length, 6); j++){
                    var item = available[j];
                    if (item.kind.flat && (!engines.pathGeometry.materials(a) || !engines.nativeObjects.objects('station').some(function(o){
                        return !!o;
                    })))continue;
                    engines.designCache.activeDesign = item.design || null;
                    for (var d = 0; d < 4; d++){
                        var ss = engines.siteSearch.sites(item.kind, root, d, a, profile, root, []);
                        for (var n = 0; n < ss.length; n++){
                            var site = ss[n], used = {}, steps = [];
                            site.footprint.concat(site.paths.map(function(t){
                                return t.p;
                            }), site.en ? [site.en, site.ex]:[]).forEach(function(t){
                                var k = engines.coordinates.key(t);
                                if (!used[k] && proposed[k]){
                                    used[k] = true;
                                    steps = steps.concat(proposed[k].steps);
                                }
                            });
                            if (!steps.length || budget < engines.constructionCosts.estimate(item.kind, item.design) + site.paths.length * 120 + steps.length * 500)continue;
                            var id = item.kind.type + ':' + engines.coordinates.key(site.origin) + ':' + site.dir;
                            if (state.prepBlocked[id] > state.cycles || engines.importFailures.importSiteBlocked(item.kind, item.design, site, a.z))continue;
                            var score = item.score - steps.length * 2;
                            if (!best || engines.buildPriority.compareBuild({priority:item.priority, score:Math.min(99, score)}, best) < 0)best = {preparation:true, decisionItem:item,site:site,z:a.z,estimatedCost:Math.ceil(1.15*(engines.constructionCosts.estimate(item.kind,item.design,site,a.z)+site.paths.length*120)), steps:steps, key:id, budget:budget, priority:item.priority, score:Math.min(99, score), landing:{p:{x:root.x, y:root.y, z:a.z}, until:state.cycles + 3}, label:'Prepare site for ' + item.kind.name + ' (' + engines.coordinates.key(site.origin) + ')'};
                            pw.best = best;
                        }
                    }
                }
            }finally{
                Object.keys(saved).forEach(function(k){
                    engines.mapSurvey.tileCache[k] = saved[k];
                });
                engines.designCache.activeDesign = null;
                engines.rideAccess.connectionCache = {};
                if (engines.workScheduler.planningWork)engines.workScheduler.planningWork.prefix = oldPrefix;
            }
        }
        if (best)state.trace.unshift('Site preparation: ' + best.steps.length + ' targeted land/tree actions for a viable project'); else if (considered)state.trace.push('Site preparation: ' + considered + ' possible tiles, no affordable complete project');
        return best;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        preparationPlan: preparationPlan,
        prepTile: prepTile,
        retreatParts: retreatParts
    });
}
