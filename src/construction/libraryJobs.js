/*
 * Autonomous Park AI v0.22.0 – construction/libraryJobs
 * Owns library jobs responsibilities.
 * Explicit dependencies: coasterStrategy, inventory, layoutOriginality, localTracks, parkState, runtimeJobs, trackGeometry, trackKnowledge, trackLibrary
 * Private variables and functions remain in this motor closure.
 */
function createLibraryJobsMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var libraryJobs;
    var libraryIndexSource;

    function mobileLibrary(){
        return engines.runtimeJobs.slicedRuntime && engines.localTracks.localTracks && engines.localTracks.localTracks.designs && engines.localTracks.localTracks.designs.length > 0;
    }

    function clearLibraryJobs(){
        libraryJobs = [];
        libraryIndexSource = engines.localTracks.localTracks;
        engines.trackLibrary.localGeometryCache = {};
    }

    function libraryCacheKey(kind){
        var inv = engines.inventory.constructionInventory();
        return kind.type + ':' + inv.filter(function(r){
            return r.type === 'ride' && r.rideType === kind.type;
        }).map(function(r){
            return r.object;
        }).sort().join(',') + ':' + (engines.coasterStrategy.adaptive() ? 'adapt':'original');
    }

    function pumpLibrary(){
        if (!libraryJobs.length)return;
        var started = Date.now(), n = 0;
        while (libraryJobs.length && n < 1 && Date.now() - started < 4){
            var job = libraryJobs[0];
            if (job.generation !== state.generation || job.key !== libraryCacheKey(job.kind) || libraryIndexSource !== engines.localTracks.localTracks){
                libraryJobs.shift();
                delete engines.trackLibrary.localGeometryCache[job.key];
                continue;
            }
            if (job.at >= job.records.length){
                job.done = true;
                libraryJobs.shift();
                continue;
            }
            var r = job.records[job.at++], d = engines.trackLibrary.replayLocal(job.kind, r);
            n++;
            engines.trackLibrary.recordReplay(job.key,r,d);
            if (d){
                warmLibraryMetrics(job.kind, d);
                if (engines.coasterStrategy.adaptive()){
                    var a = engines.trackLibrary.adaptLibrary(job.kind, r, d);
                    if (a){
                        warmLibraryMetrics(job.kind, a);
                        job.items.push(a);
                    }
                }
                job.items.push(d);
            }
            if (job.at >= job.records.length){
                job.done = true;
                libraryJobs.shift();
            }
            else if (libraryJobs.length > 1){
                libraryJobs.push(libraryJobs.shift());
            }
        }
    }

    function warmLibraryMetrics(kind, d){
        var m = engines.layoutOriginality.layoutMetrics(d);
        cachedCharacter(kind, d);
        cachedCharacterScore(kind, d, m);
    }

    function cachedCharacter(kind, d){
        if (!d.library)return engines.trackGeometry.trackCharacter(engines.trackGeometry.trackProfile(kind.type), d.steps).score;
        if (d._charScore === undefined)Object.defineProperty(d, '_charScore', {value:engines.trackGeometry.trackCharacter(engines.trackGeometry.trackProfile(kind.type), d.steps).score, configurable:true, enumerable:false});
        return d._charScore;
    }

    function cachedCharacterScore(kind, d, m){
        if (!d.library)return engines.trackKnowledge.characterScore(engines.trackGeometry.trackProfile(kind.type), m, d.steps);
        if (d._fullCharScore === undefined)Object.defineProperty(d, '_fullCharScore', {value:engines.trackKnowledge.characterScore(engines.trackGeometry.trackProfile(kind.type), m, d.steps), configurable:true, enumerable:false});
        return d._fullCharScore;
    }

    function libraryPending(kind){
        return libraryJobs.some(function(j){
            return j.key === libraryCacheKey(kind);
        });
    }

    registerInitializer(337, function () {
        libraryJobs = [];
    });

    registerInitializer(338, function () {
        libraryIndexSource = null;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        cachedCharacter: cachedCharacter,
        cachedCharacterScore: cachedCharacterScore,
        clearLibraryJobs: clearLibraryJobs,
        libraryCacheKey: libraryCacheKey,
        get libraryIndexSource() { return libraryIndexSource; },
        get libraryJobs() { return libraryJobs; },
        set libraryJobs(value) { libraryJobs = value; },
        libraryPending: libraryPending,
        mobileLibrary: mobileLibrary,
        pumpLibrary: pumpLibrary
    });
}
