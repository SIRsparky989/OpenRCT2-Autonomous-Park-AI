/*
 * Autonomous Park AI v0.22.0 – finance/constructionCosts
 * Owns construction costs responsibilities.
 * Explicit dependencies: clearance, coordinates, mapSurvey, nativeDescriptors, parkState, trackGeometry, trackLibrary
 * Private variables and functions remain in this motor closure.
 */
function createConstructionCostsMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // All values are internal currency units. Catalogue estimates formerly assumed
    // every coaster segment cost 1/30 of a complete ride. Red Shift observed ~926
    // per native piece including stations; calibrate a lower geometry-based prior.
    function trackUnit(kind){
        return kind.estimate / (kind.advanced ? 30:16) * .28;
    }

    function costLearnKey(kind, t, support){
        return kind.type + ":" + t.type + ":" + (t.lift ? 1:0) + ":" + Math.min(8, Math.floor(Math.max(0, support) / 32));
    }

    function supportAt(t, site, z){
        if (!site || !Number.isFinite(z))return Math.max(0, Math.min(192, (t.z || 0) + 16));
        var sum = 0, count = 0;
        (t.parts || []).forEach(function(f){
            var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir)), g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
            if (g){
                sum += Math.max(0, z + f.z - g.baseZ);
                count++;
            }
        });
        return count ? sum / count:16;
    }

    function trackPieceEstimate(kind, t, support){
        var d = engines.trackGeometry.descriptor(t.type), parts = Math.max(1, d && d.elements ? d.elements.length:(t.parts || []).length || 1), rise = d ? Math.abs(d.endZ - d.beginZ):0;
        var prior = trackUnit(kind) * (1 + .12 * Math.min(8, parts - 1) + .10 * Math.min(5, rise / 16) + (t.lift ? .18:0) + (engines.trackLibrary.stationPiece(t.type) ? .34:0) + (engines.trackGeometry.inversionPiece(t.type) ? .18:0)) + (Math.max(0, support) / 16) * 22;
        var nr = engines.nativeDescriptors.NATIVE_CAPABILITIES.rides[kind.type], pm = engines.nativeDescriptors.NATIVE_CAPABILITIES.prices[t.type];
        if (nr && Number.isFinite(nr.b) && pm > 0){
            var nativePrice = Math.floor(nr.b * pm / 65536), supportCost = Math.floor(Math.max(0, support) / 16) * (nr.u || 0) * parts;
            // Keep a conservative allowance for clearance/removal and indirect costs until
            // native query quotes replace it. No cheque-writing by this estimator.
            prior = Math.max(nativePrice + supportCost, Math.ceil((nativePrice + supportCost) * 1.20), prior * .72);
        }
        var sample = state.trackCostQuotes[costLearnKey(kind, t, support)];
        if (sample && Number.isFinite(sample.mean) && sample.mean > 0 && sample.n > 0){
            var w = Math.min(.92, sample.n / (sample.n + 2));
            prior = prior * (1 - w) + sample.mean * w;
        }
        return Math.ceil(prior);
    }

    function observeTrackCost(kind, t, support, cost){
        if (!kind || kind.cat !== "rollercoaster" || !Number.isSafeInteger(cost) || cost <= 0)return;
        var key = costLearnKey(kind, t, support), old = state.trackCostQuotes[key], n = old && old.n > 0 ? Math.min(40, old.n + 1):1, mean = old && Number.isFinite(old.mean) ? old.mean + (cost - old.mean) / n:cost;
        state.trackCostQuotes[key] = {n:n, mean:mean};
        if (Object.keys(state.trackCostQuotes).length > 4096)delete state.trackCostQuotes[Object.keys(state.trackCostQuotes)[0]];
    }

    // Budget possible native clearing only on the proposed construction, not
    // an entire forest. Repeated track sequences over the same tree count once.
    function siteTreeAllowance(kind, design, site, z){
        if (!site || !Number.isFinite(z) || !state.terrainWork || park.getFlag('forbidTreeRemoval'))return 0;
        var used = {}, total = 0;
        function visit(p, h, height){
            if (!p || !Number.isFinite(h))return;
            var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
            if (!g || !g.hasOwnership)return;
            var k = engines.coordinates.key(p);
            es.forEach(function(e, i){
                if (e.type !== 'small_scenery' || !engines.clearance.knownVolume(e) || e.baseZ >= h + height || e.clearanceZ <= h)return;
                var id = k + ':' + i;
                if (used[id])return;
                var m = engines.clearance.treeMetadata(e.object);
                if (m){
                    used[id] = true;
                    total += m.price;
                }
            });
        }
        if (design && site.origin)design.steps.forEach(function(t){
            (t.parts || []).forEach(function(f){
                visit(engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir)), z + f.z, 48);
            });
        });
        else (site.footprint || []).forEach(function(p){
            visit(p, z, kind.flat ? 96:32);
        });
        (site.paths || []).forEach(function(t){
            visit(t.p, t.m && Number.isFinite(t.m.z) ? t.m.z:z, 32);
        });
        (site.portals || (site.en ? [site]:[])).forEach(function(t){
            visit(t.en, Number.isFinite(t.z) ? t.z:z, 32);
            visit(t.ex, Number.isFinite(t.z) ? t.z:z, 32);
        });
        return Math.ceil(total);
    }

    function estimate(kind, design, site, z){
        var clearing = siteTreeAllowance(kind, design, site, z);
        if (!design)return kind.estimate + clearing;
        if (kind.cat !== "rollercoaster")return Math.ceil(kind.estimate * design.steps.length / (kind.advanced ? 30:16)) + clearing;
        var total = 1400, portalTiles = {};
        design.steps.forEach(function(t){
            total += trackPieceEstimate(kind, t, supportAt(t, site, z));
            if (site && Number.isFinite(z)){
                (t.parts || []).forEach(function(f){
                    var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir)), g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y)), h = z + f.z;
                    if (g && g.hasOwnership && !g.waterHeight && h < engines.clearance.terrainTop(g) && h + 48 > g.baseZ){
                        var key = p.x + ',' + p.y;
                        portalTiles[key] = Math.max(portalTiles[key] || 0, 100 + Math.ceil((engines.clearance.terrainTop(g) - h) / 8) * 60);
                    }
                });
            }
        });
        Object.keys(portalTiles).forEach(function(k){
            total += portalTiles[k];
        });
        return Math.ceil(total * 1.10) + clearing;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        estimate: estimate,
        observeTrackCost: observeTrackCost,
        supportAt: supportAt,
        trackPieceEstimate: trackPieceEstimate,
        trackUnit: trackUnit
    });
}
