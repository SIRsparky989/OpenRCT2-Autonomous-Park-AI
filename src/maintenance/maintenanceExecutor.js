/*
 * Autonomous Park AI v0.22.0 – maintenance/maintenanceExecutor
 * Owns maintenance executor responsibilities.
 * Explicit dependencies: actionGateway, assetOwnership, brakeRepair, coasterMix, coordinates, corridorState, incidentRecovery, lifecycle, maintenancePlanner, parkState, parkStorage, pathCleanup, pathGeometry, qualityRenovation, reserves, rideLifecycle, rideQuality, rideQuota, roundMonitor, terrainRecovery
 * Private variables and functions remain in this motor closure.
 */
function createMaintenanceExecutorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function runMaintenance(plan){
        if (plan.action === 'qualityrenovation' || plan.action === 'trackrepair' || plan.action === 'footpathremove' || plan.action === 'ridedemolish')engines.corridorState.resetCorridor();
        if (plan.action !== 'footpathremove' && plan.asset && (engines.incidentRecovery.holds(plan.asset.id)||engines.rideLifecycle.editorActive()))return;
        if(plan.action==='qualityrenovation'){
            try{engines.qualityRenovation.run(plan);}catch(e){plan.asset.repairProtected=true;engines.parkStorage.persistPark();engines.roundMonitor.log('Quality renovation error; protected: '+String(e));engines.lifecycle.finish();}
            return;
        }
        if (plan.action === 'trackrepair'){
            try{
                engines.brakeRepair.runTrackRepair(plan);
            }catch (e){
                plan.asset.repairProtected = true;
                engines.parkStorage.persistPark();
                engines.lifecycle.finish();
                engines.roundMonitor.log('Repair error; protected: ' + String(e));
            }
            return;
        }
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation, a = plan.asset, lifecycleLease=false, repairLease=false;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Maintenance');
        function allowed(){
            if (epoch !== state.epoch || generation !== state.generation || !state.running || !engines.lifecycle.supported() || context.paused || state.dry)return false;
            if (plan.action === 'footpathremove')return state.pathCleanup && engines.pathCleanup.pathRemovable(a);
            var r = engines.assetOwnership.findRide(a.id);
            if (!state.selfReview || !r || engines.incidentRecovery.holds(a.id)||engines.rideLifecycle.editorActive())return false;
            if (plan.action === 'ridesetstatus' && plan.args.status === 1)return engines.assetOwnership.openingIdentity(a, r) && (!engines.assetOwnership.dateDrift(a, r) || engines.assetOwnership.stillOwned(a, r)) && r.status === 'testing' && !!engines.rideQuality.rating(r) && !engines.rideQuality.extreme(engines.rideQuality.rating(r)) && !a.retire;
            if (!engines.assetOwnership.stillOwned(a, r) || a.repairJournal || a.repairProtected)return false;
            if (plan.action === 'ridesetstatus' && plan.args.status === 2)return (!!a.repairAwait && r.status === 'closed' && engines.rideQuality.emptyRide(r)) || engines.rideLifecycle.testEligible(a,r,lifecycleLease);
            if (plan.action === 'ridedemolish')return state.autoDemolish && a.retire && r.status === 'closed' && engines.rideQuality.emptyRide(r) && (!engines.qualityRenovation.repairNeeded(a,r)||(a.qualityAttempts||0)+(a.repairAttempts||0)>=3||a.qualityHold&&a.qualityHold.retireAllowed===true);
            return (state.autoDemolish||state.autoRepair) && a.retire && engines.rideQuality.emptyRide(r) && (r.status === 'testing' || r.status === 'open' || r.status === 'simulating');
        }
        function end(msg, ok){
            engines.roundMonitor.event(round, ok ? 'OK':'SKIPPED', msg);
            engines.roundMonitor.outcome(round, ok ? 'Completed':'Maintenance deferred');
            if (generation === state.generation){
                var k = engines.maintenancePlanner.maintenanceKey(plan.action, plan.args);
                if (!ok){
                    state.maintenanceRetry[k] = date.ticksElapsed + 160;
                    state.maintenanceErrors[k] = msg;
                    if(lifecycleLease)a.testStartError=msg;
                    if((lifecycleLease||repairLease)&&(engines.rideLifecycle.editorActive()||engines.rideLifecycle.editorError(msg))){
                        // Do not spend one of the three native failure attempts
                        // on an editor temporarily owning the ride.
                        if(lifecycleLease)a.lifecycleTests=Math.max(0,(a.lifecycleTests||0)-1);
                        if(repairLease&&a.repairAwait)a.repairAwait.testAttempts=Math.max(0,(a.repairAwait.testAttempts||0)-1);
                        a.editorPaused=true;engines.parkStorage.persistPark();
                    }
                }else{
                    delete state.maintenanceRetry[k];
                    delete state.maintenanceErrors[k];
                }
                state.decision = msg;
                engines.roundMonitor.log(msg);
            }
            engines.lifecycle.finish();
        }
        try{
            if (!allowed()){
                var live = plan.action === 'footpathremove' ? null:engines.assetOwnership.findRide(a.id);
                end('Maintenance no longer eligible' + (live ? ' | ' + (engines.assetOwnership.ownershipIssue(a, live) || engines.rideQuality.recoveryBlock(a, live, true) || 'status / settings changed'):''), false);
                return;
            }
            if(plan.action==='ridesetstatus'&&plan.args.status===2&&a.repairAwait&&a.repairAwait.kind==='quality'){
                a.repairAwait.testAttempts=(a.repairAwait.testAttempts||0)+1;repairLease=true;engines.parkStorage.persistPark();
            }
            if(plan.action==='ridesetstatus'&&plan.args.status===2&&!a.repairAwait){a.lifecycleTests=(a.lifecycleTests||0)+1;lifecycleLease=true;engines.parkStorage.persistPark();}
            engines.roundMonitor.event(round, 'QUERY', plan.action + ' | ' + plan.reason);
            context.queryAction(plan.action, plan.args, function(q){
                try{
                    if (!engines.actionGateway.validResult(q)){
                        end('Maintenance query rejected: ' + engines.actionGateway.errorText(q), false);
                        return;
                    }
                    if (!allowed() || (!park.getFlag('noMoney') && (plan.action !== 'ridesetstatus' && typeof q.cost !== 'number' || typeof q.cost === 'number' && q.cost > 0 && park.cash - q.cost < engines.reserves.cashReserve()))){
                        end('Maintenance query rejected / unsafe', false);
                        return;
                    }
                    engines.roundMonitor.event(round, 'EXECUTE', plan.action);
                    context.executeAction(plan.action, plan.args, function(r){
                        if (generation !== state.generation){
                            engines.lifecycle.finish();
                            return;
                        }
                        if (!engines.actionGateway.validResult(r)){
                            end('Maintenance rejected: ' + engines.actionGateway.errorText(r), false);
                            return;
                        }
                        state.actions++;
                        if (plan.action === 'ridedemolish' && !engines.assetOwnership.findRide(a.id) && state.ownedRides[a.id] === a){
                            engines.assetOwnership.releasePaths(a.id);
                            if(engines.terrainRecovery.release(a.terrainRecoveryId,a.id))engines.roundMonitor.event(round,'TERRAIN RECOVERY','Saved terrain queued after verified demolition #'+a.id);
                            delete state.ownedRides[a.id];
                            engines.rideQuota.refundAttempt(typeof a.attemptMonth === 'number' ? a.attemptMonth:a.built, round, a.id, a);
                            if (a.cat === 'rollercoaster' && !a.replacement){
                                state.coasterSlots.pending = (state.coasterSlots.pending || 0) + 1;
                                state.coasterSearchRounds = 0;
                                engines.roundMonitor.event(round, 'COASTER PRIORITY', 'Replacement reserved after demolition');
                            }
                            if (a.cat !== 'rollercoaster')state.cooldown[a.type] = state.cycles + 4;
                            state.centres = state.centres.filter(function(p){
                                return !engines.coordinates.same(p, a.site.origin);
                            });
                        }
                        if (plan.action === 'ridedemolish' && engines.assetOwnership.findRide(a.id)){
                            end('Demolition did not remove ride', false);
                            return;
                        }
                        if(plan.action==='ridedemolish'&&state.pathCleanup){
                            // Save the completed demolition before any further native
                            // action. The released path records survive interruption.
                            engines.parkStorage.persistPark();
                            if(state.storageError){end(plan.label+' | path cleanup deferred: storage unavailable',true);return;}
                            engines.pathCleanup.cleanReleased(a.id,function(){
                                return generation===state.generation&&epoch===state.epoch&&state.running&&!context.paused&&engines.lifecycle.supported()&&!state.dry;
                            },function(tag,msg){engines.roundMonitor.event(round,tag,msg);},function(result){
                                if(generation!==state.generation)return;
                                end(plan.label+' | paths '+result.removed+' removed, '+result.left+' retained / deferred',true);
                            });
                            return;
                        }
                        if (plan.action === 'footpathremove' && engines.pathGeometry.pathElement(a.p, a.z)){
                            end('Path removal did not remove path', false);
                            return;
                        }
                        if (plan.action === 'footpathremove' && !engines.pathGeometry.pathElement(a.p, a.z)){
                            delete state.ownedPaths[engines.coordinates.key(a.p) + ':' + a.z];
                            delete state.anchorCache[engines.coordinates.key(a.p)];
                            delete state.anchorCache[engines.coordinates.key(a.p) + ':' + a.z];
                        }
                        if (plan.action === 'ridesetstatus' && engines.assetOwnership.findRide(a.id) && engines.assetOwnership.findRide(a.id).status !== ['closed', 'open', 'testing'][plan.args.status]){
                            end('Status action did not change ride status', false);
                            return;
                        }
                        if(plan.action==='ridesetstatus' && plan.args.status===2 && !a.repairAwait){a.tick=date.ticksElapsed;a.reviewed=false;a.watch={last:-1,heads:{},warnings:engines.rideQuality.warningSnapshot(a.id)};delete a.testStartError;}
                        if (plan.action === 'ridesetstatus' && plan.args.status === 2 && a.repairAwait){
                            a.repairAwait.started = date.ticksElapsed;
                            a.tick = date.ticksElapsed;
                        }
                        if (plan.action === 'ridesetstatus' && plan.args.status === 1){
                            if (a.replacement){
                                state.coasterSlots.pending = Math.max(0, (state.coasterSlots.pending || 0) - 1);
                                a.replacement = false;
                                engines.roundMonitor.event(round, 'COASTER PRIORITY', 'Replacement opened; reservation released');
                            }
                            a.month = date.monthsElapsed;
                            var live = engines.assetOwnership.findRide(a.id);
                            if (live){
                                engines.coasterMix.record(a,live,a);
                                a.customers = live.totalCustomers;
                                a.profit = live.totalProfit;
                            }
                        }
                        end(plan.label, true);
                    });
                }catch (e){
                    end(String(e), false);
                }
            });
        }catch (e){
            end(String(e), false);
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runMaintenance: runMaintenance
    });
}
