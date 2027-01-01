/*
 * Autonomous Park AI v0.22.0 – learning/parkStorage
 * Owns park storage responsibilities.
 * Explicit dependencies: assetOwnership, failedFamilies, growthPolicy, layoutOriginality, lifecycle, parkState, rideQuality, trackTerrain
 * Private variables and functions remain in this motor closure.
 */
function createParkStorageMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var STORE_KEY;
    var SAVED_KEYS;

    function persistPark(){
        if (!state.storageLoaded || !engines.lifecycle.supported() || typeof context.getParkStorage !== 'function')return;
        try{
            var data = {schema:1, waterPlacementFix219:true};
            SAVED_KEYS.forEach(function(k){
                data[k] = state[k];
            });
            data.ownedRides = {};
            Object.keys(state.ownedRides).forEach(function(k){
                var a = state.ownedRides[k], copy = Object.assign({}, a);
                if (a.design && a.site){
                    copy.site = Object.assign({}, a.site);
                    delete copy.site.design;
                }
                data.ownedRides[k] = copy;
            });
            if(engines.expansionProject.valid(state.expansionProject)&&state.expansionProject.committed)data.expansionProject=state.expansionProject;
            if(state.pathCostEvidence)data.pathCostEvidence=state.pathCostEvidence;
            data.lastLandMonth = state.lastLandMonth;
            data.lastRepayMonth = state.lastRepayMonth;
            data.lastBorrowMonth = state.lastBorrowMonth;
            data.failedBorrowMonth = state.failedBorrowMonth;
            data.failedBorrowUntil = state.failedBorrowUntil;
            data.moneyCheatPending = state.moneyCheatPending;
            data.layoutSeed = state.layoutSeed;
            data.growthRecoveryPending = state.growthRecoveryPending;
            context.getParkStorage('Autonomous Park AI').set(STORE_KEY, data);
            state.storageError = false;
        }
        catch (e){
            if (!state.storageError)console.log('[Park AI] Park storage write failed: ' + String(e));
            state.storageError = true;
        }
    }

    function clearLegacyBoatWaterFailures(records){
        var removed = 0;
        Object.keys(records || {}).forEach(function(k){
            var f = records[k];
            if (k.indexOf('8:') === 0 && f && /only.*(?:on|in) water|alleen op water/i.test(String(f.last || ''))){
                delete records[k];
                removed++;
            }
        });
        return removed;
    }

    function migrateSupportFailures(records){
        var count = 0;
        Object.keys(records || {}).forEach(function(k){
            var f = records[k];
            if (f && f.untilMonth > date.monthsElapsed && engines.trackTerrain.trackSupportError({errorMessage:String(f.last || '')})){
                f.untilMonth = 0;
                f.count = 0;
                count++;
            }
        });
        return count;
    }

    function restorePark(){
        if (state.storageLoaded || !engines.lifecycle.supported())return;
        state.storageLoaded = true;
        if (typeof context.getParkStorage !== 'function'){
            state.storageError = true;
            return;
        }
        try{
            var data = context.getParkStorage('Autonomous Park AI').get(STORE_KEY);
            if (!data || data.schema !== 1){
                console.log('[Park AI] No compatible saved ownership registry; unknown rides stay protected.');
                return;
            }
            SAVED_KEYS.forEach(function(k){
                if (data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]))state[k] = data[k];
            });
            if(engines.expansionProject.valid(data.expansionProject)&&data.expansionProject.committed)state.expansionProject=data.expansionProject;
            if(data.pathCostEvidence&&typeof data.pathCostEvidence==='object')state.pathCostEvidence=data.pathCostEvidence;
            engines.failedFamilies.migrateFailedFamilies();
            var supportMigrated = migrateSupportFailures(state.importFailures);
            if (supportMigrated)console.log('[Park AI] Support height migration: ' + supportMigrated + ' global design holds released; site-specific evidence retained.');
            Object.keys(state.designGoals).forEach(function(t){
                var g = state.designGoals[t];
                if (g && g.direction === 'higher' && g.severe){
                    g.direction = 'different';
                    g.severe = false;
                }
            });
            if (data.waterPlacementFix219 !== true){
                var clearedBoat = clearLegacyBoatWaterFailures(state.importFailures);
                if (clearedBoat)console.log('[Park AI] Water placement migration: ' + clearedBoat + ' obsolete Boat Hire water-only rejection(s) cleared.');
            }
            if (!state.coasterSlots.other)state.coasterSlots.other = {};
            if (!isFinite(state.coasterSlots.pending) || state.coasterSlots.pending < 0)state.coasterSlots.pending = 0;
            ['lastLandMonth', 'lastRepayMonth', 'lastBorrowMonth', 'failedBorrowMonth'].forEach(function(k){
                if (Number.isInteger(data[k]) && data[k] >= 0 && data[k] <= date.monthsElapsed)state[k] = data[k];
            });
            state.moneyCheatPending = data.moneyCheatPending === true;
            state.layoutSeed = Number.isInteger(data.layoutSeed) && data.layoutSeed > 0 && data.layoutSeed <= 4294967295 ? data.layoutSeed:0;
            state.growthRecoveryPending = data.growthRecoveryPending === true || data.growthRecoveryPending === undefined && state.coasterSlots.pending > 0;
            state.recoveryStartsFirst = state.growthRecoveryPending;
            if (state.growthRecoveryPending)engines.growthPolicy.markGrowthRecovery();
            if (state.failedBorrowMonth === date.monthsElapsed)state.failedBorrowUntil = Number.isSafeInteger(data.failedBorrowUntil) ? Math.min(date.ticksElapsed + 800, Math.max(0, data.failedBorrowUntil)):date.ticksElapsed + 800;
            Object.keys(state.ownedRides).forEach(function(k){
                var a = state.ownedRides[k], r = engines.assetOwnership.findRide(a.id);
                if (a.design && a.site)a.site.design = a.design;
                if (!r){
                    delete state.ownedRides[k];
                    return;
                }
                if (!engines.assetOwnership.sameRide(a, r)){
                    console.log('[Park AI] Retained protected ownership record #' + k + ' for diagnosis: ' + engines.assetOwnership.identityDetails(a, r));
                    return;
                }
                if (a.design && a.site)a.site.design = a.design;
                if (a.design && engines.rideQuality.thrillRide(a))engines.layoutOriginality.rememberLayout(a.type, a.design);
                if (a.watch){
                    a.watch.last = - 1;
                    a.watch.heads = {};
                }
                if (a.repairJournal){
                    a.repairProtected = true;
                    console.log('[Park AI] Interrupted repair #' + k + ' protected; inspect manually.');
                }
                // Recheck old quality holds immediately under the new funding
                // and recovery policy. Preserve verified ownership and journals.
                if(a.qualityHold&&(!Number.isFinite(a.qualityHold.since)||a.qualityHold.since>date.ticksElapsed)&&!a.repairProtected&&!a.repairJournal)delete a.qualityHold;
                if (date.ticksElapsed < a.tick)a.tick = date.ticksElapsed;
            });
        }catch (e){
            state.storageError = true;
            console.log('[Park AI] Park storage read failed: ' + String(e));
        }
    }

    registerInitializer(12, function () {
        STORE_KEY = 'autonomousParkAI.v15';
    });

    registerInitializer(13, function () {
        SAVED_KEYS = ['attempts','coasterSlots','marketingLedger','acquisitionJournal','areaPlan','growthTip','designs','designArchive','rejectedLayouts','importFailures','seenLayouts','designGoals','bankFeedback','physicsFeedback','qualityHistory','trackCostQuotes','terrainRejects','supportRejects','failedFamilies','ownedRides','ownedPaths'];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        persistPark: persistPark,
        restorePark: restorePark
    });
}
