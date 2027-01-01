/*
 * Autonomous Park AI v0.22.0 – learning/importFailures
 * Owns import failures responsibilities.
 * Explicit dependencies: coordinates, designCache, parkState, parkStorage
 * Private variables and functions remain in this motor closure.
 */
function createImportFailuresMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Construction failures are separate from live ride ratings. Backoff is based on
    // the in-game calendar, not fast Aggressive analysis rounds, and survives park saves.
    function importedFailureKey(kind, d){
        return kind.type + ':' + d.signature;
    }

    function importSiteKey(site, z){
        return engines.coordinates.key(site.origin) + ':' + site.dir + ':' + z;
    }

    function importFailureRecord(kind, d){
        return d && d.nativeImport ? state.importFailures[importedFailureKey(kind, d)]:null;
    }

    function importTrackBlocked(kind, d){
        var f = importFailureRecord(kind, d);
        return !!(d && d.nativeImport && (engines.designCache.nativeDesignCooldown[d.signature] > state.cycles || f && f.untilMonth > date.monthsElapsed));
    }

    function importSiteBlocked(kind, d, site, z){
        var f = importFailureRecord(kind, d), at = f && f.sites && f.sites[importSiteKey(site, z)];
        return !!(at && at.untilMonth > date.monthsElapsed);
    }

    function recordImportFailure(kind, d, site, z, detail){
        var k = importedFailureKey(kind, d), f = state.importFailures[k] || {count:0, sites:{}}, m = date.monthsElapsed;
        if (!f.sites)f.sites = {};
        f.count = Math.min(8, (Math.max(0, Number(f.count) || 0) + 1));
        var delay = Math.min(8, Math.pow(2, Math.min(3, f.count - 1)));
        f.untilMonth = m + delay;
        f.month = m;
        var sk = importSiteKey(site, z);
        f.sites[sk] = {untilMonth:m + Math.max(4, delay), month:m};
        Object.keys(f.sites).sort(function(a, b){
            return f.sites[b].month - f.sites[a].month;
        }).slice(8).forEach(function(k){
            delete f.sites[k];
        });
        f.last = String(detail || 'Native track placement rejected').substring(0, 320);
        f.name = String(d.libraryName || d.signature).substring(0, 120);
        state.importFailures[k] = f;
        Object.keys(state.importFailures).sort(function(a, b){
            return state.importFailures[b].month - state.importFailures[a].month;
        }).slice(750).forEach(function(k){
            delete state.importFailures[k];
        });
        engines.parkStorage.persistPark();
        return delay;
    }

    function clearImportFailure(kind, d){
        if (d && d.nativeImport){
            delete state.importFailures[importedFailureKey(kind, d)];
            delete engines.designCache.nativeDesignCooldown[d.signature];
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        clearImportFailure: clearImportFailure,
        importedFailureKey: importedFailureKey,
        importSiteBlocked: importSiteBlocked,
        importSiteKey: importSiteKey,
        importTrackBlocked: importTrackBlocked,
        recordImportFailure: recordImportFailure
    });
}
