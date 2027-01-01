/*
 * Autonomous Park AI v0.22.0 – maintenance/brakeRepair
 * Owns brake repair responsibilities.
 * Explicit dependencies: actionGateway, assetOwnership, coordinates, layoutOriginality, lifecycle, mapSurvey, parkState, parkStorage, reserves, rideQuality, roundMonitor, trackGeometry, verification
 * Private variables and functions remain in this motor closure.
 */
function createBrakeRepairMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Local repair is intentionally narrow: replace a straight with an equivalent native brake.
    // Never edit unregistered assets or change track endpoints. A failed replacement is rolled back.
    function brakeRepairCandidate(a, r){
        if (!state.autoRepair || a.cat !== 'rollercoaster' || a.design && a.design.openTrack || (a.repairAttempts || 0)+(a.qualityAttempts || 0) >= 3 || a.repairProtected || a.repairJournal || !a.capLearned || !a.design || !a.design.steps)return null;
        var flat = engines.trackGeometry.descriptor(0), brake = engines.trackGeometry.descriptor(99), steps = a.design.steps;
        if (!flat || !brake || flat.elements.length !== 1 || brake.elements.length !== 1)return null;
        var fields = ['beginZ', 'endZ', 'beginDirection', 'endDirection', 'endX', 'endY', 'beginBank', 'endBank', 'beginSlope', 'endSlope'];
        if (fields.some(function(k){
            return (flat[k] || 0) !== (brake[k] || 0);
        }) || ['x', 'y', 'z'].some(function(k){
            return flat.elements[0][k] !== brake.elements[0][k];
        }))return null;
        var lastInv = - 1;
        steps.forEach(function(t, i){
            if (engines.trackGeometry.inversionPiece(t.type))lastInv = i;
        });
        var used = a.repairUsed || {}, best = null;
        for (var i = Math.max(2, lastInv + 1); i < steps.length - 2; i++){
            var t = steps[i], next = steps[i + 1];
            if (t.type !== 0 || t.lift || used[i] || [16, 17, 42, 43, 50, 51].indexOf(next.type) < 0)continue;
            var p = engines.coordinates.translated(a.site.origin, engines.coordinates.rotate(t, a.site.dir)), z = a.z + t.z, es = engines.mapSurvey.elements(p.x, p.y).filter(function(e){
                return e.type === 'track' && e.baseZ === z && !e.isGhost;
            });
            if (es.length !== 1 || es[0].ride !== a.id || es[0].trackType !== 0 || es[0].hasChainLift || es[0].isInverted || es[0].hasCableLift || es[0].sequence != null && es[0].sequence !== 0)continue;
            var e = es[0];
            best = {index:i, p:p, z:z, dir:(t.dir + a.site.dir) % 4, colour:e.colourScheme || 0, seat:e.seatRotation == null ? 4:e.seatRotation, speed:Math.max(8, Math.min(18, 18 - (a.repairAttempts || 0) * 3))};
            break;
        }
        return best;
    }

    function runTrackRepair(plan){
        var a = plan.asset, r = engines.assetOwnership.findRide(a.id), c = brakeRepairCandidate(a, r), round = engines.roundMonitor.latestRound(), generation = state.generation, epoch = state.epoch;
        if (!c || !r || !engines.assetOwnership.stillOwned(a, r) || r.status !== 'closed' || !engines.rideEditSafety.safe(r)){state.decision='Track repair deferred: '+engines.rideEditSafety.reason(r);engines.lifecycle.finish();return;}
        var args = {x:c.p.x * 32, y:c.p.y * 32, z:c.z, direction:c.dir, trackType:0, sequence:0}, base = {x:args.x, y:args.y, z:args.z, direction:args.direction, ride:a.id, rideType:a.type, trackType:0, brakeSpeed:0, colour:c.colour, seatRotation:c.seat, trackPlaceFlags:0, isFromTrackDesign:false};
        var placed = Object.assign({}, base, {trackType:99, brakeSpeed:c.speed});
        var oldRating = a.failedRatings || engines.rideQuality.rating(r), priorSignature=a.design.signature,before = a.fingerprint, repairDate = r.buildDate;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Repairing track');
        function active(){
            return generation === state.generation && epoch === state.epoch && state.running && state.autoRepair && !context.paused && engines.lifecycle.supported();
        }
        function sameClosed(){
            var x = engines.assetOwnership.findRide(a.id);
            return generation === state.generation && engines.assetOwnership.sameRide(a, x) && x.buildDate === repairDate && x.status === 'closed' && engines.rideEditSafety.safe(x);
        }
        function finishRepair(msg, ok){
            if (generation !== state.generation)return;
            engines.roundMonitor.event(round, ok ? 'OK':'FAILED', msg);
            engines.roundMonitor.outcome(round, ok ? 'Repair completed':'Repair deferred');
            state.decision = msg;
            engines.roundMonitor.log(msg);
            engines.lifecycle.finish();
        }
        function protect(msg){
            if (generation !== state.generation)return;
            a.repairProtected = true;
            engines.parkStorage.persistPark();
            finishRepair(msg + '; manual inspection required', false);
        }
        function restoreOriginal(msg){
            if (!sameClosed()){
                protect(msg);
                return;
            }
            var existing = engines.mapSurvey.elements(c.p.x, c.p.y).filter(function(e){
                return e.type === 'track' && e.baseZ === c.z && !e.isGhost;
            });
            if (existing.length){
                protect(msg + '; replacement tile not empty');
                return;
            }
            context.queryAction('trackplace', base, function(q){
                if (!engines.actionGateway.validResult(q) || !sameClosed()){
                    protect(msg + '; rollback quote rejected');
                    return;
                }
                context.executeAction('trackplace', base, function(rr){
                    if (!engines.actionGateway.validResult(rr) || !engines.assetOwnership.stillOwned(a, engines.assetOwnership.findRide(a.id))){
                        protect(msg + '; rollback not verified');
                        return;
                    }
                    delete a.repairJournal;
                    engines.parkStorage.persistPark();
                    finishRepair(msg + '; original track restored', false);
                });
            });
        }
        a.repairAttempts = (a.repairAttempts || 0) + 1;
        (a.repairUsed || (a.repairUsed = {}))[c.index] = true;
        context.queryAction('trackremove', args, function(q){
            if (!active() || !sameClosed() || !engines.assetOwnership.stillOwned(a, engines.assetOwnership.findRide(a.id)) || !engines.actionGateway.validResult(q) || (!park.getFlag('noMoney') && park.cash - engines.reserves.cashReserve() < 10000)){
                finishRepair('Repair preflight rejected / insufficient reserve', false);
                return;
            }
            a.repairJournal = {index:c.index, original:base, replacement:placed, fingerprint:before};
            engines.parkStorage.persistPark();
            if (state.storageError){
                delete a.repairJournal;
                finishRepair('Repair blocked: cannot persist rollback journal', false);
                return;
            }
            context.executeAction('trackremove', args, function(rr){
                if (generation !== state.generation)return;
                if (!engines.actionGateway.validResult(rr)){
                    delete a.repairJournal;
                    finishRepair('Repair removal rejected', false);
                    return;
                }
                if (!active() || !sameClosed()){
                    restoreOriginal('Repair interrupted');
                    return;
                }
                context.queryAction('trackplace', placed, function(q2){
                    if (!active() || !sameClosed() || !engines.actionGateway.validResult(q2) || (!park.getFlag('noMoney') && (typeof q2.cost !== 'number' || park.cash - q2.cost < engines.reserves.cashReserve()))){
                        restoreOriginal('Brake placement rejected');
                        return;
                    }
                    context.executeAction('trackplace', placed, function(res){
                        if (generation !== state.generation)return;
                        if (!engines.actionGateway.validResult(res)){
                            restoreOriginal('Brake placement failed');
                            return;
                        }
                        var old = a.design.steps[c.index];
                        a.design.steps[c.index] = Object.assign({}, old, {type:99});
                        if (!engines.verification.stepMatches(a.site, a.z, a.id, a.design.steps[c.index]) || !engines.verification.verifyCircuit(a.site, a.z, a.id)){
                            a.design.steps[c.index] = old;
                            protect('Brake placed but native circuit verification failed');
                            return;
                        }
                        a.fingerprint = engines.assetOwnership.rideFingerprint(a.site, a.id);
                        a.design.signature = engines.layoutOriginality.trackSignature(a.type, a.design.steps);
                        delete a.design.metrics;
                        delete a.design.physics;
                        engines.layoutOriginality.rememberLayout(a.type, a.design);
                        a.retire = false;
                        a.reviewed = false;
                        a.capLearned = false;
                        a.weakLearned = false;
                        a.failureLearned = false;
                        delete a.failureObserved;
                        delete a.qualityFailure;
                        delete a.repairJournal;
                        a.repairAwait = {before:oldRating || [], started:null,kind:'quality',testAttempts:0,solution:'trim brake before flat turn',priorSignature:priorSignature};delete a.failedRatings;delete a.qualityHold;
                        a.watch = {last: - 1, heads:{}, warnings:engines.rideQuality.warningSnapshot(a.id)};
                        engines.parkStorage.persistPark();
                        state.actions += 2;
                        finishRepair('Brake installed; original ride and station retained; retest queued', true);
                    });
                });
            });
        });
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        brakeRepairCandidate: brakeRepairCandidate,
        runTrackRepair: runTrackRepair
    });
}
