/*
 * Autonomous Park AI v0.22.0 – maintenance/assetOwnership
 * Owns asset ownership responsibilities.
 * Explicit dependencies: coordinates, layoutOriginality, mapSurvey, parkState, parkStorage, rideDemand, rideQuality, roundMonitor, verification
 * Private variables and functions remain in this motor closure.
 */
function createAssetOwnershipMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Adaptive Track Review & conservative asset cleanup. Ownership is park-local and persisted.
    function findRide(id){
        if (typeof map.getRide === "function")return map.getRide(id);
        return map.rides.filter(function(r){
            return r.id === id;
        })[0];
    }

    function recordRide(plan, id, cost, attemptMonth, terrainJob, selectedLearningTrace){
        var r = findRide(id);
        if (!r || !plan.kind.tracked)return;
        if (plan.kind.advanced || engines.rideDemand.flexibleTrack(plan.kind))engines.layoutOriginality.rememberLayout(r.type, plan.site.design);
        var savedSite = JSON.parse(JSON.stringify(plan.site));
        state.ownedRides[id] = {id:id, type:r.type, name:r.name, built:r.buildDate, site:savedSite, z:plan.z, design:savedSite.design,
            attemptMonth:attemptMonth, replacement:plan.kind.cat === 'rollercoaster' && (state.coasterSlots.pending || 0) > Object.keys(state.ownedRides).filter(function(k){
                return state.ownedRides[k].replacement;
            }).length, fingerprint:rideFingerprint(plan.site, id), watch:{last: - 1, heads:{}, warnings:engines.rideQuality.warningSnapshot(id)}, cost:cost, cat:plan.kind.cat, tick:date.ticksElapsed, month:date.monthsElapsed, lastSample: - 1, poor:0, reviewed:false, retire:false, customers:r.totalCustomers, profit:r.totalProfit};
        if(terrainJob)state.ownedRides[id].terrainRecoveryId=terrainJob;
        engines.learningTrace.complete(selectedLearningTrace,plan.kind,state.ownedRides[id]);
        engines.parkStorage.persistPark();
    }

    function recordPath(p, z, id, e){
        state.ownedPaths[engines.coordinates.key(p) + ':' + z] = {p:p, z:z, id:id, queue:e.isQueue, object:e.object, surface:e.surfaceObject, rail:e.railingsObject, slope:e.slopeDirection, orphan:false};
    }

    function releasePaths(id){
        Object.keys(state.ownedPaths).forEach(function(k){
            var a = state.ownedPaths[k];
            if (a.id === id)a.orphan = true;
        });
    }

    // The native build date can change during a ride's lifetime. Keep the original
    // construction month for quota accounting; never use date alone as proof of ownership.
    function sameRide(a, r){
        return !!a && !!r && r.id === a.id && r.type === a.type;
    }

    function knownBuildDate(a){
        return typeof a.verifiedBuildDate === 'number' ? a.verifiedBuildDate:a.built;
    }

    function dateDrift(a, r){
        return !!r && knownBuildDate(a) !== r.buildDate;
    }

    function refreshVerifiedIdentity(a, r){
        if (!dateDrift(a, r) || typeof r.buildDate !== 'number' || !isFinite(r.buildDate))return;
        var previous = knownBuildDate(a);
        a.verifiedBuildDate = r.buildDate;
        engines.parkStorage.persistPark();
        engines.roundMonitor.log('Ownership verified #' + a.id + ': build date ' + previous + ' -> ' + r.buildDate + '; original quota month retained');
    }

    // Snapshot the actual native track/portals after successful construction, not the default ride name.
    function rideFingerprint(site, id){
        var pts = {}, rows = [];
        site.design.steps.forEach(function(t){
            engines.verification.stepParts(site, t).forEach(function(f){
                pts[engines.coordinates.key(f.p)] = f.p;
            });
        });
        [site.en, site.ex].concat((site.portals || []).reduce(function(a, p){
            return a.concat([p.en, p.ex]);
        }, [])).forEach(function(p){
            if (p)pts[engines.coordinates.key(p)] = p;
        });
        Object.keys(pts).sort().forEach(function(k){
            var p = pts[k];
            engines.mapSurvey.elements(p.x, p.y).forEach(function(e){
                if (e.ride !== id || e.isGhost || e.type !== 'track' && e.type !== 'entrance')return;
                var t = e.trackType;
                if ([1, 2, 3].indexOf(t) >= 0)t = 1;
                rows.push([k, e.type, e.baseZ, e.direction, t, e.hasChainLift, e.isExit, e.station].join(':'));
            });
        });
        return rows.sort().join('|');
    }

    function openingIdentity(a, r){
        return sameRide(a, r) && !!a.site && !!a.site.origin && !!a.site.en && !!a.site.ex && engines.verification.ownTrack(a.site.origin, a.z, a.id) && engines.verification.ownEntrance(a.site.en, a.z, a.id) && engines.verification.ownEntrance(a.site.ex, a.z, a.id) && (!a.site.portals || a.site.portals.every(function(p){
            return engines.verification.ownEntrance(p.en, a.z, a.id) && engines.verification.ownEntrance(p.ex, a.z, a.id);
        }));
    }

    function identityDetails(a, r){
        return !r ? 'missing ride; stored ID ' + a.id:'ID ' + a.id + ' -> ' + r.id + ' | type ' + a.type + ' -> ' + r.type + ' | name ' + String(a.name) + ' -> ' + String(r.name) + ' | build date ' + String(knownBuildDate(a)) + ' -> ' + String(r.buildDate);
    }

    function ownershipIssue(a, r){
        if (!sameRide(a, r))return 'ride ID/type mismatch (' + identityDetails(a, r) + ')';
        if (typeof a.fingerprint !== 'string' || !a.fingerprint)return 'no saved track fingerprint';
        if (!a.site || !a.site.design || !Array.isArray(a.site.design.steps) || !a.site.design.steps.length)return 'no saved track geometry';
        if (!openingIdentity(a, r))return 'recorded station or entrance/exit missing';
        try{
            if (a.fingerprint !== rideFingerprint(a.site, a.id))return 'saved track fingerprint differs';
            if (!engines.verification.verifyCircuit(a.site, a.z, a.id))return 'native circuit verification failed';
        }catch (e){
            return 'native geometry verification unavailable: ' + String(e);
        }
        return '';
    }

    function stillOwned(a, r){
        return !ownershipIssue(a, r);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        dateDrift: dateDrift,
        findRide: findRide,
        identityDetails: identityDetails,
        openingIdentity: openingIdentity,
        ownershipIssue: ownershipIssue,
        recordPath: recordPath,
        recordRide: recordRide,
        refreshVerifiedIdentity: refreshVerifiedIdentity,
        releasePaths: releasePaths,
        rideFingerprint: rideFingerprint,
        sameRide: sameRide,
        stillOwned: stillOwned
    });
}
