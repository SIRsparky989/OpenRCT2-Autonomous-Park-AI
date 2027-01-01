/*
 * Autonomous Park AI v0.22.0 – maintenance/maintenancePlanner
 * Owns maintenance planner responsibilities.
 * Explicit dependencies: assetOwnership, brakeRepair, coordinates, designExperience, designOptions, districtStrategy, incidentRecovery, layoutOriginality, liveRideObserver, moduleSettings, monitorWindow, nativeTrackReader, parkState, parkStorage, pathCleanup, pathGeometry, qualityRenovation, reserves, rideCatalog, rideLifecycle, rideQuality, roundMonitor, runtimeJobs, scenario
 * Private variables and functions remain in this motor closure.
 */
function createMaintenancePlannerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var reviewOffset;
    var urgentOffset;

    function proposeRetirement(a, r, propose, why,manual,alerts){
        if (r.status !== 'closed'){
            propose(a, 'ridesetstatus', {ride:a.id, status:0}, 'Close rejected AI ride #' + a.id, 320, why);
            return;
        }
        if(!engines.rideEditSafety.safe(r)){
            var waiting='Track edit #'+a.id+' deferred: '+engines.rideEditSafety.reason(r);
            state.trace.push(waiting);if(alerts)alerts.push(waiting);return;
        }
        var needsQuality=engines.qualityRenovation.repairNeeded(a,r), tries=(a.qualityAttempts||0)+(a.repairAttempts||0);
        if(needsQuality&&a.qualityHold&&date.ticksElapsed<a.qualityHold.retryAt&&(a.qualityHold.revision===engines.globalMemory.revision||a.qualityHold.exhaustedChecks>0)&&!(a.qualityHold.retireAllowed&&state.autoDemolish)){
            state.trace.push(a.qualityHold.reason);
            if(alerts)alerts.push(a.qualityHold.reason);
            return;
        }
        var renovation=engines.qualityRenovation.candidate(a,r);
        if(needsQuality)state.trace.push('Quality diagnosis #'+a.id+': '+engines.qualityRenovation.diagnosis(a,r).summary);
        if(renovation&&engines.qualityRenovation.affordable(a,renovation)){
            propose(a,'qualityrenovation',{ride:a.id},'Improve AI coaster #'+a.id+' ('+renovation.name+')',350,why+'; '+renovation.diagnosis+'; preserve tested station and circuit endpoints');
            return;
        }
        var c = engines.brakeRepair.brakeRepairCandidate(a, r);
        if (c){
            propose(a, 'trackrepair', {ride:a.id, index:c.index}, 'Repair AI coaster #' + a.id + ' (brake before flat turn)', 340, why);
            return;
        }
        if (a.repairProtected || a.repairJournal){
            state.trace.push('Repair #' + a.id + ' protected: manual inspection required');
            return;
        }
        // A measured-quality problem is not a construction failure. Do not
        // silently demolish an intact coaster just because this revision lacks
        // a safe geometrically compatible edit. Persist a visible retry hold.
        if(needsQuality){
            var status=renovation?'funding deferred: needs '+engines.qualityRenovation.reserveFor(a,renovation)+' internal units; available '+Math.max(0,park.cash-engines.reserves.cashReserve()):
                tries>=3?'edit attempts exhausted':a.design.openTrack?'no compatible verified launch redesign':engines.designCache.repairStatus(a.id,a.design.signature);
            var since=a.qualityHold&&Number.isFinite(a.qualityHold.since)?a.qualityHold.since:date.ticksElapsed;
            var timedOut=date.ticksElapsed-since>=4096;
            var exhausted=!!renovation||timedOut||status.indexOf('exhausted')>=0||status.indexOf('no compatible')>=0;
            if(timedOut)status+='; bounded recovery window elapsed';
            var prior=a.qualityHold&&a.qualityHold.exhaustedChecks||0;
            // Do not count queued background jobs as failed repairs. After
            // three separated exhausted reviews, an intact *failed* AI ride
            // can be retired under the existing auto-demolish policy. Keep
            // exact ownership, occupancy and native-action safeguards.
            var checks=exhausted?prior+1:0;
            if(state.autoDemolish&&exhausted&&(tries>=3||checks>=3||timedOut)&&(engines.rideQuality.qualityFailure(a,a.failedRatings||engines.rideQuality.rating(r))||a.soft>=2||a.harsh>=2||a.retestUnavailable)&&!manual&&!state.dry){
                a.qualityHold={reason:'Compatible repair routes exhausted',retryAt:date.ticksElapsed,revision:engines.globalMemory.revision,exhaustedChecks:checks,since:since,retireAllowed:true};
                engines.growthPolicy.markGrowthRecovery();engines.parkStorage.persistPark();
                propose(a,'ridedemolish',{ride:a.id,modifyType:0},'Replace exhausted failed AI coaster #'+a.id,330,'Bounded repair reviews or edits exhausted; no compatible improvement, verified closed and empty');
                return;
            }
            var reason='Quality #'+a.id+' retained: '+tries+'/3 edit attempts; '+status+'; retry '+checks+'/3'+(!state.autoDemolish?'; replacement disabled by user':'');
            state.trace.push(reason);if(alerts)alerts.push(reason);
            if(!manual&&!state.dry){
                if(!a.qualityHold||a.qualityHold.reason!==reason)engines.roundMonitor.log(reason);
                a.qualityHold={reason:reason,retryAt:date.ticksElapsed+(exhausted?1024:128),revision:engines.globalMemory.revision,exhaustedChecks:checks,since:since};engines.parkStorage.persistPark();
            }
            return;
        }
        if(!state.autoDemolish){state.trace.push('Recovery #'+a.id+': replacement disabled by user');return;}
        propose(a, 'ridedemolish', {ride:a.id, modifyType:0}, 'Remove retired AI ride #' + a.id, 330, why);
    }

    function maintenanceKey(action, args){
        return action + ':' + JSON.stringify(args);
    }

    function maintenancePlan(s, manual, urgentOnly){
        if (!engines.moduleSettings.autoReview())return null;
        var choices = [], alerts = [];
        function propose(a, action, args, label, score, reason){
            var k = maintenanceKey(action, args);
            if (state.maintenanceRetry[k] > date.ticksElapsed){
                var msg = 'Maintenance cooldown: ' + label + ' | ' + (state.maintenanceErrors[k] || 'retry pending');
                state.trace.push(msg);
                if (a.retire)alerts.push(msg);
                return;
            }
            choices.push({maintenance:true, asset:a, action:action, args:args, label:label, score:score, reason:reason});
        }
        if (state.selfReview){
            map.rides.forEach(function(r){
                var kind = engines.rideCatalog.CATALOG.filter(function(k){
                    return k.type === r.type && k.cat === 'rollercoaster';
                })[0], rv = engines.rideQuality.rating(r);
                if (kind && !state.ownedRides[r.id] && rv && (engines.rideQuality.extreme(rv) || engines.rideQuality.veryWeak({cat:'rollercoaster'}, rv))){
                    var msg = 'Unregistered coaster #' + r.id + ' ' + r.name + ' E/I/N ' + engines.rideQuality.ratingText(rv) + '; protected (no saved AI ownership)';
                    state.trace.push(msg);
                    alerts.push(msg);
                }
            });
        }
        var reviewKeys = Object.keys(state.ownedRides);
        if (engines.runtimeJobs.slicedRuntime && !manual && reviewKeys.length > 4){
            var urgent = [], normalKeys = [];
            reviewKeys.forEach(function(k){
                var a = state.ownedRides[k], r = engines.assetOwnership.findRide(a.id);
                if (!r || r.status === 'testing' || r.status === 'closed' || a.retire || a.repairAwait || a.repairJournal || a.repairProtected || engines.rideQuality.qualityFailure(a, engines.rideQuality.rating(r)))urgent.push(k); else normalKeys.push(k);
            });
            function rotateReview(keys, offset, n){
                if (!keys.length)return [];
                var at = offset % keys.length;
                return keys.slice(at).concat(keys.slice(0, at)).slice(0, n);
            }
            reviewKeys = rotateReview(urgent, urgentOffset, 4);
            urgentOffset += reviewKeys.length;
            if (!urgentOnly){
                var batch = rotateReview(normalKeys, reviewOffset, 4);
                reviewOffset += batch.length;
                reviewKeys = reviewKeys.concat(batch);
            }
        }
        if (state.selfReview)reviewKeys.forEach(function(k){
            var a = state.ownedRides[k], r = engines.assetOwnership.findRide(a.id), rv = r ? engines.rideQuality.rating(r):null, badQuality = a.retestUnavailable?'':engines.rideQuality.qualityFailure(a, rv);
            // Incident recovery owns the lifecycle until tested or manually inspected.
            if(r&&engines.incidentRecovery.holds(r.id))return;
            if(r&&engines.rideLifecycle.editorActive()){
                if(!manual&&!state.dry&&(r.status==='testing'||r.status==='closed')&&a.mixCounted!==true&&!a.retire&&!a.failureObserved&&!a.repairProtected&&!a.repairJournal&&!a.editorPaused){
                    a.editorPaused=true;engines.parkStorage.persistPark();
                }
                state.trace.push('Ride review #'+a.id+': construction window active; deferred without rejecting layout');
                return;
            }
            if (urgentOnly && (!r || r.status !== 'testing' && !a.retire && r.status !== 'closed' && !badQuality && !a.repairAwait && !a.repairJournal && !a.repairProtected))return;
            if (!engines.assetOwnership.sameRide(a, r)){
                state.trace.push('Review #' + a.id + ': identity mismatch (' + engines.assetOwnership.identityDetails(a, r) + '); demolition protected');
                if (!r || r.status !== 'testing' || !engines.assetOwnership.openingIdentity(a, r)){
                    state.trace.push('Opening blocked: recorded station/portals or ride type unavailable');
                    if (badQuality || a.retire)alerts.push('Recovery #' + a.id + ' blocked: ' + engines.assetOwnership.ownershipIssue(a, r));
                    return;
                }
                state.trace.push('Opening identity verified by recorded station and portals; native opening allowed');
            }
            var issue = engines.assetOwnership.ownershipIssue(a, r), exact = !issue;
            var observed = null;
            if (engines.assetOwnership.dateDrift(a, r)){
                var detail = 'Review #' + a.id + ': ' + engines.assetOwnership.identityDetails(a, r);
                state.trace.push(detail + ' | ' + (exact ? 'geometry verified; date informational':issue));
                if (exact && !a.repairProtected && !a.repairJournal && !manual && !state.dry)engines.assetOwnership.refreshVerifiedIdentity(a, r);
                else if (!exact){
                    if (badQuality || a.retire || r.status === 'testing')alerts.push('Recovery #' + a.id + ' blocked: ' + issue + ' | ' + engines.assetOwnership.identityDetails(a, r));
                    return;
                }
            }
            if (a.repairProtected || a.repairJournal){
                alerts.push('Repair #' + a.id + ' protected: interrupted / unverified repair; inspect manually');
                return;
            }
            // A UI-only interruption is not a geometry or test failure. Do
            // not reset a crash, an owned-track mismatch or an opened ride.
            if(exact&&!manual&&!state.dry&&a.editorPaused){
                delete a.editorPaused;
                if(!a.retire&&!a.failureObserved&&!a.repairProtected&&!a.repairJournal&&a.mixCounted!==true&&(r.status==='closed'||r.status==='testing')){
                    a.lifecycleTests=0;a.tick=date.ticksElapsed;a.reviewed=false;delete a.testStartError;
                    a.watch={last:-1,heads:{},warnings:engines.rideQuality.warningSnapshot(a.id)};
                    if(a.repairAwait){a.repairAwait.started=r.status==='testing'?date.ticksElapsed:null;a.repairAwait.testAttempts=0;delete a.repairAwait.cleared;}
                    state.trace.push('Lifecycle #'+a.id+': editor closed, exact geometry verified; resume native test');
                }
                engines.parkStorage.persistPark();
            }
            if (a.repairAwait){
                if (!exact){
                    alerts.push('Repair #' + a.id + ' blocked: ' + issue);
                    return;
                }
                // A previously accepted native test can be interrupted between
                // scans. Retry on closed status without learning a false stall,
                // bounded by the existing quality test attempt cap.
                if(r.status==='closed'&&a.repairAwait.started!==null&&!manual&&!state.dry&&(a.repairAwait.testAttempts||0)<3){
                    a.repairAwait.started=null;delete a.repairAwait.cleared;
                    engines.parkStorage.persistPark();
                }
                if(a.repairAwait.kind==='quality'&&(a.repairAwait.testAttempts||0)>=3&&r.status==='closed'){
                    var message='Quality renovation #'+a.id+': native retest rejected three times; '+(state.autoDemolish?'review verified closed ride for replacement':'replacement disabled');
                    alerts.push(message);
                    if(!manual&&!state.dry){
                        a.failedRatings=a.repairAwait.before;a.retestUnavailable=true;a.retire=true;a.failureObserved={reason:'Native retest did not start after three attempts'};
                        delete a.repairAwait;delete a.qualityHold;
                        engines.parkStorage.persistPark();
                    }
                    return;
                }
                if (r.status === 'closed' && a.repairAwait.started === null){
                    propose(a, 'ridesetstatus', {ride:a.id, status:2}, 'Retest repaired AI ride #' + a.id, 335, 'Track repair installed; obtain fresh native ratings');
                    return;
                }
                if (a.repairAwait.started !== null){
                    var ageRepair = date.ticksElapsed - a.repairAwait.started;
                    // Commit the native run BEFORE waiting for changed ratings. A repeat
                    // measurement can be identical and still be a completed experiment.
                    if(exact&&rv&&!manual&&!state.dry&&engines.liveRideObserver.hasPending(a.id)&&engines.nativeTrackReader.freshMeasurement(r))
                        engines.liveRideObserver.commit(r,a.site.design,rv,'ai');
                    var measured=rv&&engines.telemetryJournal.freshFor(r,a.design,a.repairAwait.started,rv);
                    var fresh = rv && (measured||engines.rideQuality.ratingText(rv) !== engines.rideQuality.ratingText(a.repairAwait.before));
                    if (!rv && !manual && !state.dry)a.repairAwait.cleared = true;
                    if (!rv || (!fresh && !a.repairAwait.cleared)||a.repairAwait.kind==='quality'&&(r.status!=='testing'||!engines.nativeTrackReader.freshMeasurement(r))){
                        var failedRepair = !manual && !state.dry && r.status === 'testing' && engines.rideQuality.watchTest(a, r, date.ticksElapsed);
                        if (failedRepair){
                            delete a.repairAwait;
                            a.failureObserved = failedRepair;
                            engines.rideQuality.learnTestFailure(a, r, failedRepair);
                            engines.parkStorage.persistPark();
                            alerts.push('Repair #' + a.id + ' test failed: ' + failedRepair.reason);
                            return;
                        }
                        if (ageRepair < engines.rideQuality.LONG_TEST_TIMEOUT){
                            alerts.push('Repair #' + a.id + ' awaiting new test ratings');
                            return;
                        }
                        if (!manual && !state.dry){
                            delete a.repairAwait;
                            a.retire = true;
                            a.failureObserved = {reason:'Repair did not produce fresh ratings'};
                            if(r.status==='testing')propose(a,'ridesetstatus',{ride:a.id,status:0},'Close timed-out retest #'+a.id,350,'No verified fresh result; retain for repair review');
                            engines.parkStorage.persistPark();
                        }
                        return;
                    }
                    if (!manual && !state.dry){
                        state.trace.push('Repair #' + a.id + ' ratings ' + engines.rideQuality.ratingText(a.repairAwait.before) + ' -> ' + engines.rideQuality.ratingText(rv));
                        engines.roundMonitor.log('Repair #' + a.id + ' ratings ' + engines.rideQuality.ratingText(a.repairAwait.before) + ' -> ' + engines.rideQuality.ratingText(rv));
                        if(a.repairAwait.kind==='quality'){
                            a.qualityResults=(a.qualityResults||[]).slice(-5).concat([{before:a.repairAwait.before,after:rv.slice(),solution:a.repairAwait.solution,diagnosis:a.repairAwait.diagnosis,priorSignature:a.repairAwait.priorSignature,signature:a.design.signature,tick:date.ticksElapsed}]);
                        }
                        delete a.repairAwait;
                        engines.parkStorage.persistPark();
                    }else return;
                }
            }
            // Capture a completed measured AI run before review can close/remove
            // the ride. Exact ownership includes the native circuit verification.
            if(exact&&rv&&!manual&&!state.dry&&engines.liveRideObserver.hasPending(a.id)&&engines.nativeTrackReader.freshMeasurement(r))
                engines.liveRideObserver.commit(r,a.site.design,rv,'ai');
            // Reject before status-specific logic, even if an earlier test was accepted.
            if (badQuality){
                var report = 'QUALITY #' + a.id + ' ' + r.name + ' E/I/N ' + engines.rideQuality.ratingText(rv) + ' | ' + badQuality;
                state.trace.push(report);
                alerts.push(report);
                if (engines.assetOwnership.sameRide(a, r) && !manual && !state.dry)engines.rideQuality.markQualityFailure(a, r, rv, badQuality, exact);
                var blocked = issue || (!state.autoDemolish&&!state.autoRepair ? 'automatic repair/removal disabled':'') || (!engines.rideQuality.emptyRide(r) ? 'occupied / occupancy unverified (isEmpty=' + String(r.isEmpty) + ', guests=' + String(r.guestCount) + ')':'');
                if (blocked){
                    alerts.push('Recovery #' + a.id + ' blocked: ' + blocked);
                    state.trace.push('Recovery #' + a.id + ' blocked: ' + blocked);
                    return;
                }
                if (r.status === 'closed' || r.status === 'testing' || r.status === 'open' || r.status === 'simulating')proposeRetirement(a, r, propose, badQuality,manual,alerts);
                else alerts.push('Recovery #' + a.id + ' blocked: unsupported status ' + r.status);
                return;
            }
            // Retire is sticky across native status changes, even when closing clears ratings.
            if (a.retire){
                var why = a.qualityFailure || a.failureObserved && a.failureObserved.reason || 'Previously rejected design';
                var barrier = issue || (!state.autoDemolish&&!state.autoRepair ? 'automatic repair/removal disabled':'') || (!engines.rideQuality.emptyRide(r) ? 'occupied / occupancy unverified (isEmpty=' + String(r.isEmpty) + ', guests=' + String(r.guestCount) + ')':'');
                if (barrier){
                    alerts.push('Recovery #' + a.id + ' blocked: ' + barrier);
                    state.trace.push('Recovery #' + a.id + ' blocked: ' + barrier);
                    return;
                }
                if (r.status === 'closed' || r.status === 'open' || r.status === 'testing' || r.status === 'simulating')proposeRetirement(a, r, propose, why,manual,alerts);
                else alerts.push('Recovery #' + a.id + ' blocked: unsupported status ' + r.status);
                return;
            }
            // Detect and learn before checking whether demolition is possible.
            if (engines.assetOwnership.sameRide(a, r) && (r.status === 'testing' || r.status === 'closed' && (!engines.rideQuality.rating(r) || a.retire))){
                if (r.status === 'testing')observed = (!manual && !state.dry) ? engines.rideQuality.watchTest(a, r, date.ticksElapsed):a.watch && a.watch.failure;
                else {
                    var warning = (park.messages || []).filter(function(m){
                        return engines.rideQuality.speedWarning(m, a.id) && a.watch && !a.watch.warnings[engines.rideQuality.warningKey(m)];
                    })[0];
                    observed = a.watch && a.watch.failure || warning && {reason:'Native speed / circuit warning: ' + warning.text, physics:true};
                }
                if (observed){
                    state.trace.push('TEST FAILURE #' + a.id + ': ' + observed.reason);
                    if (!manual && !state.dry){
                        var firstFailure = !a.failureObserved;
                        a.failureObserved = observed;
                        if (exact || a.fingerprint && a.fingerprint === engines.assetOwnership.rideFingerprint(a.site, a.id)){
                            engines.rideQuality.learnTestFailure(a, r, observed);
                        }else {
                            state.trace.push('Failure recorded; design attribution withheld: changed geometry');
                            if (firstFailure)engines.parkStorage.persistPark();
                        }
                        if (firstFailure)engines.roundMonitor.log('Test failed #' + a.id + ': ' + observed.reason + (engines.rideQuality.recoveryBlock(a, r, exact) ? ' | ' + engines.rideQuality.recoveryBlock(a, r, exact):''));
                    }
                    if (engines.rideQuality.recoveryBlock(a, r, exact)){
                        var reason = 'Recovery #' + a.id + ' deferred: ' + (issue ? issue + '; ':'') + engines.rideQuality.recoveryBlock(a, r, exact);
                        state.trace.push(reason);
                        alerts.push(reason);
                    }
                }
            }
            if (exact && a.name !== r.name){
                state.trace.push('Review #' + a.id + ': name changed; verified native track/portals retain ownership');
            }
            if (!exact){
                state.trace.push('Review #' + a.id + ': geometry mismatch; demolition protected; native opening check allowed');
                if (r.status !== 'testing')return;
            }
            var age = date.ticksElapsed - a.tick, score = rv ? engines.rideQuality.measuredScore(a, rv):null;
            state.trace.push('Review #' + a.id + ' ' + a.design.signature + ' | ' + r.status + ' | ' + (rv ? 'E/I/N ' + rv.join('/') + ' score ' + score.toFixed(1):'waiting for real ratings') + ' | customers ' + r.totalCustomers + ' | profit ' + r.totalProfit + ' | downtime ' + r.downtime);
            if (rv && exact && !manual && !state.dry && (r.status === 'testing' || r.status === 'open') && engines.rideQuality.veryWeak(a, rv) && !observed && !a.failureObserved){
                engines.rideQuality.learnWeak(a, r, rv);
            }
            if (r.status === 'testing'){
                if (a.retire && exact && state.autoDemolish && engines.rideQuality.emptyRide(r)){
                    propose(a, 'ridesetstatus', {ride:a.id, status:0}, 'Close retired test #' + a.id, 290, a.watch && a.watch.failure ? a.watch.failure.reason:'Previously rejected design');
                    return;
                }
                if (observed || a.failureObserved){
                    state.trace.push('Rejected test #' + a.id + '; awaiting safe recovery');
                    return;
                }
                if (rv){
                    var bad = engines.rideQuality.extreme(rv) || !!a.weakLearned;
                    if (exact && !manual && !state.dry && !a.reviewed){
                        engines.designExperience.learn(a.type, a.design, score, bad, r);
                        a.reviewed = true;
                        if (!bad && !engines.rideQuality.tooSoft(a, rv) && !engines.rideQuality.demanding(rv) && state.designGoals[a.type] && ['higher', 'different'].indexOf(state.designGoals[a.type].direction) >= 0){
                            delete state.designGoals[a.type];
                            state.trace.push('Improvement target reached #' + a.id);
                        }
                        if (bad){
                            a.retire = true;
                            if (engines.rideQuality.thrillRide(a))engines.layoutOriginality.rejectLayout(a.type, a.design);
                            if (engines.rideQuality.thrillRide(a) && engines.rideQuality.demanding(rv))state.designGoals[a.type] = {direction:'lower', hill:a.design.hill, inversions:a.design.inversions || 0};
                        }
                        if (typeof r.maxLateralGs === 'number')state.trace.push('Measured G: lateral ' + r.maxLateralGs + ' vertical ' + r.maxPositiveVerticalGs + '/' + r.maxNegativeVerticalGs + ' speed ' + r.maxSpeed + ' airtime ' + r.totalAirTime);
                        state.trace.push('LEARN ' + a.design.signature + ' score ' + score.toFixed(1) + ' | ' + (bad ? 'penalize design':'reward design'));
                    }
                    if (bad){
                        state.trace.push(a.weakLearned ? 'Very weak coaster: recovery required':'Intensity/nausea cap 13.00 exceeded');
                        if (exact && state.autoDemolish && engines.rideQuality.emptyRide(r))propose(a, 'ridesetstatus', {ride:a.id, status:0}, 'Close failed test #' + a.id, 250, a.weakLearned ? 'Very weak measured coaster':'Intensity/nausea above hard cap 13.00');
                    }
                    else if (engines.assetOwnership.openingIdentity(a, r))propose(a, 'ridesetstatus', {ride:a.id, status:1}, 'Open tested ride #' + a.id, 240, 'Measured ratings ready; native opening check; I/N cap 13.00' + (engines.rideQuality.demanding(rv) ? '; high intensity/nausea: observe demand':engines.rideQuality.tooSoft(a, rv) ? '; improve after operating review':''));
                    else state.trace.push('Opening blocked: original track origin or portal missing');
                }else {
                    var failure = observed || a.watch && a.watch.failure;
                    if (failure){
                        if (exact && engines.rideQuality.emptyRide(r) && state.autoDemolish)propose(a, 'ridesetstatus', {ride:a.id, status:0}, 'Close failed test #' + a.id, 290, failure.reason);
                    }else state.trace.push('Test watchdog #' + a.id + ': ' + age + ' ticks; monitoring vehicle progress');
                }
            }else if (r.status === 'open' && rv){
                if (engines.rideQuality.extreme(rv) && !manual && !state.dry){
                    a.retire = true;
                    if (engines.rideQuality.thrillRide(a) && engines.rideQuality.demanding(rv))state.designGoals[a.type] = {direction:'lower', hill:a.design.hill, inversions:a.design.inversions || 0};
                }
                // Evaluate monthly, after at least two months of actual operation. Do not equate no demand in an empty park with a bad design.
                if (!manual && !state.dry && s.open && s.guests >= (engines.rideQuality.demanding(rv) ? 50:100) && date.monthsElapsed - a.month >= 2 && a.lastSample !== date.monthsElapsed && typeof r.totalCustomers === 'number' && typeof r.totalProfit === 'number'){
                    var delta = r.totalCustomers - a.customers, profit = r.totalProfit - a.profit, poor = (!s.noMoney && delta < 5 && profit < 0) || (typeof r.downtime === 'number' && r.downtime >= 35 && (s.noMoney ? delta < 5:profit < 0));
                    var excessiveDemand = engines.rideQuality.demanding(rv) && delta < 5;
                    a.harsh = excessiveDemand ? (a.harsh || 0) + 1:0;
                    if (a.harsh >= 2 && (state.autoDemolish||state.autoRepair) && !engines.scenario.objectiveQualified(r, engines.scenario.scenarioObjective())){
                        a.retire = true;
                        a.failedRatings=rv.slice();
                        if (engines.rideQuality.thrillRide(a))state.designGoals[a.type] = {direction:'lower', hill:a.design.hill, inversions:a.design.inversions || 0};
                        state.trace.push('DOWNGRADE: high intensity/nausea and fewer than 5 customers in two observations; prefer fewer inversions / calmer design');
                    }
                    var soft = engines.rideQuality.tooSoft(a, rv) && !engines.rideQuality.demanding(rv);
                    a.soft = soft ? (a.soft || 0) + 1:0;
                    if (a.soft >= 2 && (poor || delta < 5) && (state.autoDemolish||state.autoRepair) && !engines.scenario.objectiveQualified(r, engines.scenario.scenarioObjective()) && !engines.scenario.ratingRisk()){
                        a.retire = true;
                        a.failedRatings=rv.slice();
                        state.designGoals[a.type] = {direction:'higher', hill:a.design.hill, inversions:a.design.inversions || 0};
                        state.trace.push('UPGRADE: measured soft ride and low demand; diagnose and improve');

                    }
                    a.poor = poor ? a.poor + 1:0;
                    a.lastSample = date.monthsElapsed;
                    a.customers = r.totalCustomers;
                    a.profit = r.totalProfit;
                    engines.designExperience.learn(a.type, a.design, Math.max(0, Math.min(100, score + (!s.noMoney && profit > 0 ? 10:0) - (poor || excessiveDemand ? 35:0))), poor || excessiveDemand);
                    if (a.poor >= 3 && !engines.scenario.objectiveQualified(r, engines.scenario.scenarioObjective()) && !engines.scenario.ratingRisk())a.retire = true;
                    state.trace.push('LEARN monthly ' + a.design.signature + ' | customers ' + delta + ' | profit ' + profit + ' | ' + (poor ? 'poor':'acceptable'));
                }
                state.trace.push('Review #' + a.id + ' poor monthly samples ' + a.poor + '/3');
                if (a.retire && (state.autoDemolish||state.autoRepair) && engines.rideQuality.emptyRide(r) && (!engines.scenario.objectiveQualified(r, engines.scenario.scenarioObjective()) || engines.rideQuality.extreme(rv)))propose(a, 'ridesetstatus', {ride:a.id, status:0}, 'Close poor AI ride #' + a.id, 250, engines.rideQuality.extreme(rv) ? 'Intensity/nausea above hard cap 13.00':a.harsh >= 2 ? 'High intensity/nausea and repeated low demand':engines.rideQuality.tooSoft(a, rv) ? 'Soft thrill ride: replace with stronger design':'Repeated poor operating results');
            }else if (r.status === 'closed'){
                if(engines.rideLifecycle.testEligible(a,r))propose(a,'ridesetstatus',{ride:a.id,status:2},'Resume unopened AI ride test #'+a.id,345,'Verified closed AI track ride; bounded empty test');
                else if(!a.reviewed&&!a.retire){var why='Lifecycle #'+a.id+': test deferred ('+((a.lifecycleTests||0)>=3?'three native test attempts exhausted': 'identity, crash or occupancy')+')'+(a.testStartError?' | '+a.testStartError:'');state.trace.push(why);alerts.push(why);}
                if (a.retire && (state.autoDemolish||state.autoRepair) && engines.rideQuality.emptyRide(r))proposeRetirement(a,r,propose,'Closed, empty and still matches own design',manual,alerts);
            }
        });
        var pathBlocks = {}, protectedDistrict = engines.districtStrategy.activeArea();
        if (state.pathCleanup)Object.keys(state.ownedPaths).forEach(function(k){
            var a = state.ownedPaths[k];
            if (a.orphan && !engines.pathGeometry.pathElement(a.p, a.z)){
                if (!manual && !state.dry){
                    delete state.ownedPaths[k];
                    delete state.anchorCache[k];
                }
                return;
            }
            if (a.id === - 1 && !a.foundation && !a.infrastructure && typeof a.expires === 'number' && date.ticksElapsed >= a.expires && !state.expansionProject && !(a.district && protectedDistrict) && !manual && !state.dry)a.orphan = true;
            if (a.orphan){
                var why = engines.pathCleanup.pathRemovalReason(a);
                if (!why)propose(a, 'footpathremove', {x:a.p.x * 32, y:a.p.y * 32, z:a.z}, 'Remove orphan AI path ' + engines.coordinates.key(a.p), a.queue?305:245, 'Unused leaf; native removal includes attached path additions'); else pathBlocks[why] = (pathBlocks[why] || 0) + 1;
            }
        });
        if (Object.keys(pathBlocks).length)state.trace.push('Orphan paths deferred: ' + Object.keys(pathBlocks).map(function(k){
            return k + ' ' + pathBlocks[k];
        }).join(' | '));
        choices.sort(function(a, b){
            return b.score - a.score;
        });
        choices.forEach(function(c){
            state.trace.push('Maintenance ' + c.label + ': ' + c.reason);
        });
        if (!manual && !state.dry){
            var report = alerts.slice(0, 20);
            if (JSON.stringify(report) !== JSON.stringify(state.recoveryReport)){
                state.recoveryReport = report;
                engines.monitorWindow.refreshMonitor();
            }
        }
        return choices[0] || null;
    }

    registerInitializer(578, function () {
        reviewOffset = 0;
    });

    registerInitializer(579, function () {
        urgentOffset = 0;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        maintenanceKey: maintenanceKey,
        maintenancePlan: maintenancePlan,
        get reviewOffset() { return reviewOffset; },
        set reviewOffset(value) { reviewOffset = value; },
        get urgentOffset() { return urgentOffset; },
        set urgentOffset(value) { urgentOffset = value; }
    });
}
