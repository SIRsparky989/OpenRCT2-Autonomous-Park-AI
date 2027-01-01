/*
 * Autonomous Park AI v0.22.0 – maintenance/rideQuality
 * Owns ride quality responsibilities.
 * Explicit dependencies: courseQuality, designCache, designExperience, globalMemory, layoutOriginality, learningTrace, liveRideObserver, parkState, parkStorage, qualityMemory, roundMonitor, scenario
 * Private variables and functions remain in this motor closure.
 */
function createRideQualityMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var RATING_CAP;
    var WATCH_INTERVAL;
    var STALL_TICKS;
    var NO_PROGRESS_TICKS;
    var NO_DATA_TIMEOUT;
    var LONG_TEST_TIMEOUT;

    function rating(r){
        var values = [r.excitement, r.intensity, r.nausea];
        return values.every(function(v){
            return typeof v === 'number' && isFinite(v) && v >= 0 && v < 32767;
        }) && values.some(function(v){
            return v > 0;
        }) ? values:null;
    }

    function thrillRide(a){
        return a.cat === 'rollercoaster' || a.cat === 'water';
    }

    function speedWarning(m, id){
        return m && m.type === 'attraction' && m.subject === id && /(not enough speed|insufficient speed|not have enough speed|does not have enough speed|too slow to|te weinig snelheid|niet genoeg snelheid|onvoldoende snelheid|niet voldoende snelheid|haalt.*niet|komt.*niet rond|does not complete|cannot complete|not returned to|returned to.*yet|stuck or has stalled|nog niet teruggekeerd|vastgelopen of stil komen te staan)/i.test(String(m.text || ''));
    }

    function warningKey(m){
        return [m.month, m.day, m.subject, m.text].join('|');
    }

    function warningSnapshot(id){
        var seen = {};
        (park.messages || []).forEach(function(m){
            if (speedWarning(m, id))seen[warningKey(m)] = true;
        });
        return seen;
    }

    function watchTest(a, r, now){
        if (!a.watch)a.watch = {last: - 1, heads:{}, warnings:warningSnapshot(a.id)};
        var w = a.watch;
        if (w.failure)return w.failure;
        var age = now - a.tick, rv = rating(r);
        var msgs = park.messages || [];
        for (var i = 0; i < msgs.length; i++){
            var m = msgs[i];
            if (speedWarning(m, a.id) && !w.warnings[warningKey(m)])return w.failure = {reason:'Native speed / circuit warning: ' + m.text, physics:true};
        }
        if (rv)return null;
        if (w.last >= 0 && now - w.last < WATCH_INTERVAL)return null;
        w.last = now;
        var ids = r.vehicles || [], heads = [];
        if (typeof map.getEntity === 'function')ids.forEach(function(id){
            var c = map.getEntity(id);
            if (c && c.ride === a.id && typeof c.x === 'number' && typeof c.y === 'number' && typeof c.z === 'number')heads.push(c);
        });
        if (!heads.length && age >= NO_DATA_TIMEOUT)return w.failure = {reason:'No vehicle data / ratings after ' + NO_DATA_TIMEOUT + ' ticks', physics:false};
        for (i = 0; i < heads.length; i++){
            var c = heads[i], k = String(c.id), t = c.trackLocation, loc = c.x + ',' + c.y + ',' + c.z, piece = t ? [t.x, t.y, t.z, t.direction, t.trackType].join(','):Math.floor(c.x / 32) + ',' + Math.floor(c.y / 32) + ',' + Math.floor(c.z / 16), onTrack = c.status === 'travelling' || c.status === 'travelling_boat' || c.status === 'departing';
            var h = w.heads[k];
            if (!h)h = w.heads[k] = {pos:loc, move:now, novel:now, seen:{}, departed:false};
            if (loc !== h.pos){
                h.pos = loc;
                h.move = now;
            }
            if (!h.seen[piece]){
                h.seen[piece] = true;
                h.novel = now;
            }
            if (onTrack)h.departed = true;
            if (c.isCrashed || c.status === 'crashed' || c.status === 'crashing')return w.failure = {reason:'Vehicle crash reported', physics:false};
            // Station queues and block brakes are deliberately excluded.
            if (onTrack && h.departed && age >= STALL_TICKS && now - h.move >= STALL_TICKS && c.velocity === 0)return w.failure = {reason:'Train stationary on track for ' + STALL_TICKS + ' ticks at ' + piece, physics:true};
            if (!a.design.openTrack && onTrack && h.departed && age >= NO_PROGRESS_TICKS && now - h.novel >= NO_PROGRESS_TICKS && now - h.move < STALL_TICKS && Object.keys(h.seen).length < Math.max(4, a.design.steps.length * .65))return w.failure = {reason:'Train not reaching new track sections for ' + NO_PROGRESS_TICKS + ' ticks at ' + piece, physics:true};
        }
        if (age >= LONG_TEST_TIMEOUT)return w.failure = {reason:'No valid ratings after ' + LONG_TEST_TIMEOUT + ' ticks (moving or waiting)', physics:false};
        return null;
    }

    function learnTestFailure(a, r, f){
        engines.qualityMemory.recordQualityRejection(a, f.reason);
        if (a.failureLearned)return;
        a.failureLearned = true;
        engines.designExperience.learn(a.type, a.design, 0, true, r);
        if (thrillRide(a))engines.layoutOriginality.rejectLayout(a.type, a.design);
        a.reviewed = true;
        a.retire = true;
        if (f.physics){
            engines.liveRideObserver.failure(a,r,f);
            engines.learningTrace.result(a,a.design,null,true);
            engines.globalMemory.record(a.type,a.design,null,{source:'ai',physics:true});
            var cache = engines.designCache.freeDesignCache[a.type + ':' + state.profile];
            if (cache)cache.round = - 1000;
            var p = state.physicsFeedback[a.type] || (state.physicsFeedback[a.type] = {});
            p.stalls = (p.stalls || 0) + 1;
            p.failedHill = a.design.hill;
            p.failedInversions = a.design.inversions || 0;
            delete state.designGoals[a.type];
        }
        state.trace.push('LEARN FAILED TEST ' + a.design.signature + ' | ' + f.reason + ' | ' + (f.physics ? 'increase energy margin; fewer consecutive inversions':'avoid repeating unverified variant'));
        engines.parkStorage.persistPark();
    }

    function extreme(rv){
        return rv[1] > RATING_CAP || rv[2] > RATING_CAP;
    }

    function demanding(rv){
        var pref = engines.scenario.guestPreference();
        return rv[1] > (pref.gentle ? pref.limit + 100:900) || rv[2] > (pref.gentle ? 400:650);
    }

    function ratingTargets(a){
        var pref = engines.scenario.guestPreference(), o = engines.scenario.scenarioObjective();
        if (pref.gentle)return [a.cat === 'rollercoaster' ? (engines.scenario.objectiveCoaster(o) ? o.type === '10RollercoastersLength' ? 700:600:250):150, 0];
        if(a.cat==='rollercoaster'&&[4,87,95].indexOf(a.type)>=0&&!engines.scenario.objectiveCoaster(o))return [[350,150],[400,200],[400,250]][state.profile];
        return a.cat === 'rollercoaster' ? [[450, 300], [550, 450], [700, 600]][state.profile]:[350, 150];
    }

    function tooSoft(a, rv){
        if (engines.scenario.guestPreference().gentle)return false;
        var target = ratingTargets(a);
        return thrillRide(a) && (rv[0] < target[0] || rv[1] < target[1]);
    }

    // Catastrophically low measured coasters are failed designs, not merely below a target.
    function minimumCoasterExcitement(a){
        if (engines.scenario.guestPreference().gentle)return 250;
        if (state.profile !== 2)return state.profile === 1 ? 300:250;
        return engines.courseQuality.compactCoasterType(a.type) ? 300:400;
    }

    function veryWeak(a, rv){
        return a.cat === 'rollercoaster' && (rv[0] < minimumCoasterExcitement(a) || !engines.scenario.guestPreference().gentle && rv[1] < 150);
    }

    function learnWeak(a, r, rv){
        if (a.weakLearned)return;
        a.failedRatings=rv.slice();
        a.weakLearned = true;
        a.reviewed = true;
        a.retire = true;
        engines.designExperience.learn(a.type, a.design, 0, true, r);
        engines.layoutOriginality.rejectLayout(a.type, a.design);
        var m = engines.layoutOriginality.layoutMetrics(a.design);
        state.designGoals[a.type] = {direction:'different', hill:a.design.hill, inversions:a.design.inversions || 0, length:a.design.steps.length, complexity:m.complexity, peaks:m.peaks, terrain:!!a.design.terrainCreative, severe:false};
        var cache = engines.designCache.freeDesignCache[a.type + ':' + state.profile];
        if (cache)cache.round = - 1000;
        state.trace.push('UPGRADE NOW #' + a.id + ': very low ratings ' + rv.join('/') + '; reject original layout as measured; diagnose and renovate before retirement');
        engines.parkStorage.persistPark();
    }

    // Hard quality failures are independent of ride status and previous positive reviews.
    function qualityFailure(a, rv){
        return !rv ? '':extreme(rv) ? 'Intensity/nausea above hard cap 13.00':veryWeak(a, rv) ? 'Measured coaster below minimum quality (E ' + (rv[0] / 100).toFixed(2) + '; min ' + (minimumCoasterExcitement(a) / 100).toFixed(2) + '; I ' + (rv[1] / 100).toFixed(2) + (engines.scenario.guestPreference().gentle ? '':'; min 1.50') + ')':'';
    }

    function ratingText(rv){
        return rv.map(function(v){
            return (v / 100).toFixed(2);
        }).join('/');
    }

    function markQualityFailure(a, r, rv, reason, exact){
        var first = a.qualityFailure !== reason;
        a.qualityFailure = reason;
        a.retire = true;
        a.failedRatings = rv.slice();
        if (exact){
            engines.qualityMemory.recordQualityRejection(a, reason);
            if (extreme(rv) && !a.capLearned){
                // A failed design is counted once; later hard-cap readings still update its feedback.
                if (!a.failureLearned && !a.weakLearned)engines.designExperience.learn(a.type, a.design, 0, true, r);
                else {
                    if (typeof r.maxLateralGs === 'number' && Math.abs(r.maxLateralGs) > 1.8)state.bankFeedback[a.type] = true;
                    if (typeof r.maxPositiveVerticalGs === 'number'){
                        var f = state.physicsFeedback[a.type] || (state.physicsFeedback[a.type] = {});
                        f.highVertical = r.maxPositiveVerticalGs > 4.5;
                    }
                }
                if (thrillRide(a)){
                    engines.layoutOriginality.rejectLayout(a.type, a.design);
                    state.designGoals[a.type] = {direction:'lower', hill:a.design.hill, inversions:a.design.inversions || 0};
                }
                for (var p = 0; p < 3; p++){
                    var cache = engines.designCache.freeDesignCache[a.type + ':' + p];
                    if (cache)cache.round = - 1000;
                }
                a.capLearned = true;
                a.reviewed = true;
                if (engines.designCache.designJob)engines.designCache.designJob = null;
                engines.parkStorage.persistPark();
            }else if (!extreme(rv) && !a.weakLearned){
                learnWeak(a, r, rv);
                if (engines.designCache.designJob)engines.designCache.designJob = null;
            }
        }
        if (first){
            engines.parkStorage.persistPark();
            engines.roundMonitor.log('QUALITY REJECT #' + a.id + ' ' + r.name + ' | E/I/N ' + ratingText(rv) + ' | ' + reason);
        }
    }

    function measuredScore(a, rv){
        return Math.max(0, Math.min(100, 50 + rv[0] / 10 - Math.max(0, rv[1] - 450) / 12 - rv[2] / 20 - (tooSoft(a, rv) ? 25:0)));
    }

    function emptyRide(r){
        return r.isEmpty !== false && !(typeof r.guestCount === 'number' && r.guestCount !== 0) && (r.isEmpty === true || r.guestCount === 0);
    }

    function recoveryBlock(a, r, exact){
        return (!exact ? 'ownership/geometry not verified; ':'') + (!state.autoDemolish ? 'automatic removal disabled; ':'') + (!emptyRide(r) ? 'occupancy unverified or occupied (isEmpty=' + String(r.isEmpty) + ', guestCount=' + String(r.guestCount) + '); ':'');
    }

    registerInitializer(548, function () {
        RATING_CAP = 1300;
    });

    // Watch only AI-recorded testing rides. No writes to vehicle physics.
    registerInitializer(549, function () {
        WATCH_INTERVAL = 80;
    });

    registerInitializer(550, function () {
        STALL_TICKS = 1200;
    });

    registerInitializer(551, function () {
        NO_PROGRESS_TICKS = 2000;
    });

    registerInitializer(552, function () {
        NO_DATA_TIMEOUT = 4800;
    });

    registerInitializer(553, function () {
        LONG_TEST_TIMEOUT = 12000;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        demanding: demanding,
        emptyRide: emptyRide,
        extreme: extreme,
        learnTestFailure: learnTestFailure,
        learnWeak: learnWeak,
        get LONG_TEST_TIMEOUT() { return LONG_TEST_TIMEOUT; },
        markQualityFailure: markQualityFailure,
        measuredScore: measuredScore,
        qualityFailure: qualityFailure,
        rating: rating,
        ratingText: ratingText,
        recoveryBlock: recoveryBlock,
        speedWarning: speedWarning,
        thrillRide: thrillRide,
        tooSoft: tooSoft,
        veryWeak: veryWeak,
        warningKey: warningKey,
        warningSnapshot: warningSnapshot,
        watchTest: watchTest
    });
}
