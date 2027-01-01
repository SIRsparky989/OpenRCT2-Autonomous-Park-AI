/*
 * Autonomous Park AI v0.22.0 – construction/constructionExecutor
 * Construction transaction with guarded native actions and cleanup.
 * Explicit dependencies: actionGateway, assetOwnership, buildVolume, coasterEngineering, coasterMix, config, constructionCosts, coordinates, corridorState, courseQuality, designCache, districtStrategy, failedFamilies, growthPolicy, importFailures, launchDesign, layoutOriginality, learningTrace, lifecycle, loanRepayment, mainWindow, mapSurvey, moduleSettings, networkExpansion, parkAnalysis, parkState, parkStorage, pathCleanup, pathGeometry, preparationPlanner, projectCredit, reserves, rideAccess, rideDemand, rideQuality, rideQuota, roundMonitor, runtimeJobs, siteSearch, spatialFailures, terrainPreflight, terrainRecovery, topLevel, trackDetour, trackGeometry, trackLibrary, trackTerrain, verification, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createConstructionExecutorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function runConstruction(plan){
        engines.corridorState.resetCorridor(!plan.expansionProject);
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation, site = plan.site, z = plan.z, id = null, steps = [], index = 0;
        var attemptMonth = null, projectFailure=null;
        {
            var conflict = engines.verification.portalConflict(site,z);
            if(!conflict && site.design && site.design.nativeImport)conflict=engines.verification.accessConflict(site,z);
            if (conflict){
                state.blocked[plan.key] = state.cycles + 24;
                state.decision = 'Site changed before construction: ' + conflict;
                engines.roundMonitor.event(round, 'SITE REJECTED', state.decision);
                if (round)round.failureSummary = [state.decision, 'Design: ' + plan.label];
                engines.roundMonitor.outcome(round, 'Site rejected before creating ride');
                engines.mainWindow.refresh();
                return;
            }
        }
        if(!plan.expansionProject&&engines.districtStrategy.reserveConflict(plan.kind,Number.isFinite(plan.estimatedCost)?plan.estimatedCost:engines.constructionCosts.estimate(plan.kind,site.design,site,z),engines.parkAnalysis.analyse(),plan.budget,plan.priority)){
            state.decision='Discretionary investment would consume reserved attraction funds';
            engines.roundMonitor.outcome(round,'Investment reserve protected');return;
        }
        if(engines.districtStrategy.conflict(plan.kind,site,z,plan.args.rideObject)){
            state.decision='Site reserved for another strategic attraction';
            engines.roundMonitor.outcome(round,'Reservation changed');return;
        }
        if (!engines.rideDemand.liveTypeAllowed(plan.kind, plan.budget)){
            state.decision = 'Ride availability, budget or diversity changed';
            engines.roundMonitor.outcome(round, 'Design/type rejected');
            engines.roundMonitor.log(state.decision);
            return;
        }
        var gate=engines.coasterEngineering.siteGate(plan.kind,site.design,site,z,plan.budget,site.design?engines.constructionCosts.estimate(plan.kind,site.design,site,z):0,plan.sourceContext);
        if(!gate.ok){
            state.decision='Engineering preflight rejected: '+gate.reason;
            engines.roundMonitor.event(round,'DESIGN REJECTED',state.decision);
            engines.roundMonitor.outcome(round,'Design rejected before creating ride');engines.roundMonitor.log(state.decision);return;
        }
        engines.districtStrategy.adopt(plan);
        var selectedLearningTrace=engines.learningTrace.capture(plan.kind,site.design);
        if(plan.expansionProject&&plan.expansionProject.committed){plan.expansionProject.phase='building';engines.parkStorage.persistPark();}
        state.busy = true;
        var spent = 0, activeStep = null, lastNativeTrackReject = null;
        engines.roundMonitor.outcome(round, 'Building');
        engines.roundMonitor.event(round, 'PLAN', plan.label + ' | cap ' + (isFinite(plan.budget) ? engines.config.money(plan.budget):'unlimited'));
        function alive(){
            return epoch === state.epoch && generation === state.generation && state.running && engines.lifecycle.supported() && !context.paused && (plan.kind.type === 45 ? state.atm:engines.moduleSettings.autoBuild());
        }
        var accessValidated = false, siteCheckReason = null, completed = false, failed = false, landChanges = 0, terrainJob = null, landJournal = {}, builtLand = {}, preflightLand = {}, preflightFingerprints = {}, preflightEdited = false, reroutes = 0, avoid = [], landLimit = Math.min(384, Math.max(48, site.design ? site.design.steps.length * 3:48));
        function rideNow(){
            return map.rides.filter(function(r){
                return r.id === id;
            })[0];
        }
        function completeCore(){
            if (completed)return;
            completed = true;
            if (plan.kind.cat === 'rollercoaster')engines.roundMonitor.event(round, 'ACTUAL COST', engines.config.money(spent) + ' total construction | native confirmed');
            state.projects++;
            state.alternativeChecks = {};
            engines.networkExpansion.noteBuilt(plan.kind);
            engines.growthPolicy.noteBuiltPlacement(plan.kind,!!(rideNow()&&rideNow().status==='open'));
            state.centres.push(site.origin);
            site.paths.forEach(function(s){
                if (!s.queue)state.anchorCache[engines.coordinates.key(s.p) + ':' + z] = {x:s.p.x, y:s.p.y, z:z};
            });
            state.incomplete = null;
            var district = engines.districtStrategy.activeArea();
            // Validate against the stored pre-construction reservation: its footprint
            // is now occupied by the intended ride, so activeArea can legitimately fail.
            var reserved=state.areaPlan;
            if (reserved&&reserved.p&&engines.districtStrategy.destination(reserved,plan.kind,site,z,plan.args.rideObject)){
                district=reserved;
                (district.route || []).forEach(function(t){
                    var a = state.ownedPaths[engines.coordinates.key(t.p) + ':' + t.z];
                    if (a && a.id === - 1 && a.district){
                        a.infrastructure = true;
                        delete a.expires;
                        delete a.district;
                        a.orphan = false;
                    }
                });
                state.areaPlan = {month:district.month};
                engines.roundMonitor.event(round, 'DISTRICT USED', 'New attraction connected to strategic expansion area');
            }
            if (plan.expansionProject){
                plan.expansionProject.route.forEach(function(t){
                    var a = state.ownedPaths[engines.coordinates.key(t.p) + ':' + t.z];
                    if (a && a.id === - 1){
                        a.id = id;
                        a.orphan=false;
                        delete a.expires;
                    }
                });
                state.expansionProject = null;
                if(plan.expansionProject.committed)engines.expansionProject.report('completed',plan.kind.name+' | native ride #'+id+' verified; lifecycle review continues');
            }
            engines.importFailures.clearImportFailure(plan.kind, site.design);
            engines.assetOwnership.recordRide(plan, id, spent, attemptMonth, terrainJob, selectedLearningTrace);
            var opened=rideNow();if(opened&&opened.status==='open')engines.coasterMix.record(plan.kind,opened,state.ownedRides[id]);
            if(terrainJob)engines.terrainRecovery.owned(terrainJob,id);
            engines.roundMonitor.event(round, 'RECOVERY SAFE', 'Ride built; optional scenery cannot block restart');
        }
        function settle(msg){
            if (generation !== state.generation)return;
            if(projectFailure&&state.expansionProject===plan.expansionProject){
                var ep=plan.expansionProject;
                if(ep.committed&&/budget|cash reserve|interrupted|stopped/i.test(projectFailure)&&!rideNow()&&engines.expansionProject.prefixValid(ep)&&!/unresolved [1-9]/.test(msg)){
                    ep.phase='ride waiting';ep.lastReason=projectFailure;ep.retryTick=date.ticksElapsed+128;delete ep.rideId;
                    engines.expansionProject.report('paused',plan.kind.name+' | failed construction rolled back; access retained | '+projectFailure);
                }else engines.expansionProject.release(ep,projectFailure+' | '+msg);
            }
            state.incomplete = null;
            state.snapshot = engines.parkAnalysis.analyse();
            state.decision = msg;
            engines.roundMonitor.event(round, 'RECOVERY', msg);
            engines.lifecycle.finish();
            engines.roundMonitor.log(msg);
        }
        function liveLand(p){
            var g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
            return g ? {z:g.baseZ, slope:g.slope}:null;
        }
        function sameLand(a, b){
            return !!a && !!b && a.z === b.z && a.slope === b.slope;
        }
        function restoreLand(journal, done){
            var keys = Object.keys(journal).reverse(), restored = 0, skipped = 0;
            function nextRestore(){
                if (!alive() || generation !== state.generation){
                    if (generation === state.generation)done(restored, skipped + keys.length);
                    return;
                }
                if (!keys.length){
                    done(restored, skipped);
                    return;
                }
                var k = keys.shift(), a = journal[k], p = a.p;
                function onward(ok){
                    if (ok)restored++; else {
                        skipped++;
                        engines.roundMonitor.event(round, 'TERRAIN RESTORE SKIPPED', k + ' | changed, occupied, unsafe or native rejection');
                    }
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = nextRestore; else nextRestore();
                }
                if (sameLand(liveLand(p), a.before)){
                    if (landJournal[k]){landJournal[k].last = a.before;engines.terrainRecovery.syncRestored(terrainJob,landJournal[k]);}
                    onward(true);
                    return;
                }
                function safe(){
                    return alive() && generation === state.generation && !engines.terrainRecovery.isProtected(terrainJob,p) && engines.trackTerrain.trackLandSafe(p, id) && sameLand(liveLand(p), a.last);
                }
                if (!safe()){
                    onward(false);
                    return;
                }
                var args = {x:p.x * 32, y:p.y * 32, height:a.before.z / 8, style:a.before.slope};
                try{
                    context.queryAction('landsetheight', args, function(q){
                        if (generation !== state.generation)return;
                        if (!safe() || !engines.actionGateway.validResult(q) || (!park.getFlag('noMoney') && (typeof q.cost !== 'number' || !isFinite(q.cost) || park.cash < Math.max(0, q.cost)))){
                            onward(false);
                            return;
                        }
                        try{
                            context.executeAction('landsetheight', args, function(r){
                                if (generation !== state.generation)return;
                                var ok = engines.actionGateway.validResult(r) && sameLand(liveLand(p), a.before);
                                if (ok){
                                    state.actions++;
                                    if (landJournal[k]){landJournal[k].last = a.before;engines.terrainRecovery.syncRestored(terrainJob,landJournal[k]);}
                                    engines.roundMonitor.event(round, 'TERRAIN RESTORED', k + ' Z ' + a.before.z + ' slope ' + a.before.slope);
                                }
                                onward(ok);
                            });
                        }catch (e){
                            onward(false);
                        }
                    });
                }catch (e){
                    onward(false);
                }
            }
            nextRestore();
        }
        function restoreProject(msg){
            if(terrainJob)engines.terrainRecovery.release(terrainJob,id);
            restoreLand(landJournal, function(ok, skip){
                settle(msg + ' | terrain restored ' + ok + ', unresolved ' + skip);
            });
        }
        function cleanupFailedPaths(done){
            if(!state.pathCleanup||id===null){done('path cleanup disabled or no created ride');return;}
            engines.pathCleanup.cleanReleased(id,alive,function(tag,msg){engines.roundMonitor.event(round,tag,msg);},function(r){
                if(round&&round.failureSummary)round.failureSummary.push('Paths: '+r.removed+' removed; '+r.left+' deferred'+(r.detail?' | '+r.detail:''));
                done('paths removed '+r.removed+', deferred '+r.left);
            });
        }

        function failure(msg){
            if (failed)return;
            if (activeStep && activeStep.trackIndex !== undefined && lastNativeTrackReject && engines.trackTerrain.trackStructuralError(lastNativeTrackReject) && !/budget|cash reserve|interrupted|site changed|verification failed|temporary occupancy/i.test(msg)){
                var failedTrack = site.design && site.design.steps[activeStep.trackIndex];
                if (failedTrack){
                    engines.spatialFailures.rememberTerrainReject(plan.kind, site, z, failedTrack, preflightFingerprints[activeStep.trackIndex]);
                    if (engines.trackTerrain.trackSupportError(lastNativeTrackReject))engines.spatialFailures.rememberSupportProfile(plan.kind, site.design, site, z, failedTrack, activeStep.trackIndex);
                    engines.roundMonitor.event(round, engines.trackTerrain.trackSupportError(lastNativeTrackReject) ? 'SUPPORT MEMORY':'TERRAIN MEMORY', 'Same piece, direction, height and unchanged site deferred for two months');
                    engines.parkStorage.persistPark();
                }
            }
            if(!plan.kind.tracked&&activeStep&&activeStep.name==='trackplace'&&lastNativeTrackReject&&engines.trackTerrain.trackSupportError(lastNativeTrackReject)){
                engines.spatialFailures.rememberFlatSupport(plan.kind,site,z);
                engines.roundMonitor.event(round,'SUPPORT MEMORY','Native refusal of this non-track footprint and height; unchanged site deferred, alternatives remain eligible');
                engines.parkStorage.persistPark();
            }
            failed = true;
            state.constructionMisses = Math.min(1000, (state.constructionMisses || 0) + 1);
            state.noSiteRounds = Math.max(state.constructionMisses, Math.min(1000, (state.noSiteRounds || 0) + 1));
            state.spaceMisses = Math.max(state.constructionMisses, Math.min(1000, (state.spaceMisses || 0) + 1));
            if (plan.kind.flat)engines.growthPolicy.markGrowthRecovery();
            if (plan.finance && plan.finance.borrowed > 0){
                engines.loanRepayment.deferFailedProjectCredit();
                engines.parkStorage.persistPark();
                engines.roundMonitor.event(round, 'LOAN DEFERRED', 'Failed financed project; further borrowing paused for 800 ticks; unused cash retained');
            }
            if(plan.expansionProject)projectFailure=msg;
            if (!completed && generation === state.generation && plan.kind.tracked)engines.roundMonitor.event(round, 'DESIGN', 'Construction failure; no measured design rating recorded');
            if (landChanges)engines.roundMonitor.event(round, 'TERRAIN', 'Project terrain journal: ' + Object.keys(landJournal).length + ' tiles');
            if (round){
                round.failureSummary = ['Failed: ' + msg, 'Design: ' + plan.label];
                if (activeStep){
                    round.failureSummary.push('Action: ' + activeStep.name + engines.roundMonitor.position(activeStep.args) + (activeStep.trackIndex === undefined ? '':' | piece ' + (activeStep.trackIndex + 1) + '/' + site.design.steps.length + ' | type ' + activeStep.args.trackType + ' | Z ' + activeStep.args.z));
                    if (lastNativeTrackReject)round.failureSummary.push('Native error: ' + engines.actionGateway.errorText(lastNativeTrackReject));
                    if (activeStep.name === 'trackplace'){
                        var wp = {x:activeStep.args.x / 32, y:activeStep.args.y / 32}, wg = engines.mapSurvey.surface(engines.mapSurvey.elements(wp.x, wp.y));
                        round.failureSummary.push('Track environment: ' + (wg ? 'ground Z ' + wg.baseZ + ' | water Z ' + (wg.waterHeight || 0) + ' | requested Z ' + activeStep.args.z + ' | ' + (wg.hasOwnership ? 'owned':'not owned'):'no surface'));
                    }
                }
            }
            engines.roundMonitor.event(round, 'FAILED', msg);
            engines.roundMonitor.outcome(round, 'Failed: ' + msg);
            state.blocked[plan.key] = state.cycles + (plan.kind.tracked ? 6:24);
            if (site.design && site.design.nativeImport){
                if (lastNativeTrackReject && engines.trackTerrain.trackSupportError(lastNativeTrackReject)){
                    // Do not block the entire imported track for a site-specific support limit.
                    // Exact volume and equivalent imported support profiles already live in
                    // persisted failure memory; the regular project key has a short cooldown.
                    engines.roundMonitor.event(round, 'SUPPORT RETRY', 'Same rejected volume deferred; other heights and sites remain eligible');
                }else{
                    engines.designCache.nativeDesignCooldown[site.design.signature] = state.cycles + 6;
                    if (id !== null && activeStep && activeStep.name === 'trackplace' && lastNativeTrackReject && String(msg).indexOf('trackplace:') === 0 && String(msg).indexOf('site changed') < 0 && String(msg).indexOf('budget') < 0 && String(msg).indexOf('verification failed') < 0){
                        var delay = engines.importFailures.recordImportFailure(plan.kind, site.design, site, z, msg);
                        engines.roundMonitor.event(round, 'DESIGN RETRY', 'Only this imported layout paused for ' + delay + ' calendar month(s); same site blocked longer; other layouts remain eligible');
                    }else if (String(msg).indexOf('site changed') >= 0 || String(msg).indexOf('ACCESS BLOCKED') >= 0){
                        var fk = engines.importFailures.importedFailureKey(plan.kind, site.design), f = state.importFailures[fk] || {count:0, sites:{}, untilMonth:0};
                        if (!f.sites)f.sites = {};
                        f.month = date.monthsElapsed;
                        f.sites[engines.importFailures.importSiteKey(site, z)] = {untilMonth:date.monthsElapsed + 4, month:date.monthsElapsed};
                        Object.keys(f.sites).sort(function(a, b){
                            return f.sites[b].month - f.sites[a].month;
                        }).slice(8).forEach(function(k){
                            delete f.sites[k];
                        });
                        f.last = String(msg).substring(0, 320);
                        f.name = site.design.libraryName;
                        state.importFailures[fk] = f;
                        engines.roundMonitor.event(round, 'SITE RETRY', 'Same site held for 4 calendar months; design may be tried elsewhere');
                        engines.parkStorage.persistPark();
                    }else engines.roundMonitor.event(round, 'DESIGN RETRY', 'Only this imported layout paused for 6 rounds; other layouts remain eligible');
                }
            }else if(!(lastNativeTrackReject&&engines.trackTerrain.trackSupportError(lastNativeTrackReject)))state.cooldown[plan.kind.type] = state.cycles + (plan.kind.tracked ? 2:8);
            if (generation !== state.generation){
                engines.lifecycle.finish();
                return;
            }
            var r = id === null ? null:rideNow();
            if(r && plan.kind.tracked && activeStep && activeStep.name==='ridesetstatus' && state.selfReview &&
                r.type===plan.kind.type && r.status==='closed' && alive() && engines.rideQuality.emptyRide(r)){
                var validClosed=false;
                try{validClosed=activeStep.check();}catch(e){}
                if(validClosed){
                    completeCore();
                    var retained=state.ownedRides[id];
                    if(retained){retained.testStartError=msg;retained.lifecycleTests=0;engines.parkStorage.persistPark();}
                    engines.growthPolicy.markGrowthRecovery();
                    engines.roundMonitor.outcome(round,'Built; test deferred');
                    settle('Lifecycle: fully verified closed ride #'+id+' retained for native test retry | '+msg);
                    return;
                }
            }
            if (r && (r.status === 'open' || (completed && r.status === 'testing'))){
                completeCore();
                engines.roundMonitor.outcome(round, 'Completed (warning)');
                settle('Recovery: open ride #' + id + ' retained');
                return;
            }
            if (!r){
                if(terrainJob)engines.terrainRecovery.release(terrainJob,id);
                if (id !== null){
                    engines.assetOwnership.releasePaths(id);
                    engines.rideQuota.refundAttempt(attemptMonth, round, id, plan.kind);
                    attemptMonth = null;
                }
                cleanupFailedPaths(function(paths){
                    restoreProject('Skipped: ' + plan.label + ' - ' + msg + ' | ' + paths);
                });
                return;
            }
            // Only a ride created by this active transaction may be demolished. Never touch an open ride or a manually interrupted project.
            if (!alive() || r.status !== 'closed' || r.type !== plan.kind.type){
                settle('Recovery: ride #' + id + ' left for inspection');
                return;
            }
            var args = {ride:id, modifyType:0};
            engines.roundMonitor.event(round, 'QUERY', 'ridedemolish #' + id);
            function eligible(){
                var current = rideNow();
                return alive() && generation === state.generation && current && current.status === 'closed' && current.type === plan.kind.type && engines.rideQuality.emptyRide(current);
            }
            try{
                context.queryAction('ridedemolish', args, function(q){
                    if (generation !== state.generation){
                        engines.lifecycle.finish();
                        return;
                    }
                    if (!eligible() || !engines.actionGateway.validResult(q) || (!park.getFlag('noMoney') && (typeof q.cost !== 'number' || q.cost > 0))){
                        settle('Recovery: ride #' + id + ' retained; cleanup not safe');
                        return;
                    }
                    try{
                        engines.roundMonitor.event(round, 'EXECUTE', 'ridedemolish #' + id);
                        context.executeAction('ridedemolish', args, function(result){
                            if (generation !== state.generation){
                                engines.lifecycle.finish();
                                return;
                            }
                            if (engines.actionGateway.validResult(result) && !rideNow()){
                                state.actions++;
                                if(terrainJob)engines.terrainRecovery.release(terrainJob,id);
                                engines.assetOwnership.releasePaths(id);
                                engines.rideQuota.refundAttempt(attemptMonth, round, id, plan.kind);
                                cleanupFailedPaths(function(paths){
                                    restoreProject('Recovery: removed failed AI ride #' + id + ' | ' + paths);
                                });
                            }
                            else settle('Recovery: ride #' + id + ' retained; cleanup rejected');
                        });
                    }catch (e){
                        settle('Recovery: cleanup error #' + id + ' ' + String(e));
                    }
                });
            }catch (e){
                settle('Recovery: cleanup unavailable #' + id);
            }
        }
        function guard(){
            if (!alive()){
                if (generation === state.generation && id !== null && !completed){
                    state.incomplete = id;
                    state.cooldown[plan.kind.type] = state.cycles + 8;
                    engines.roundMonitor.event(round, 'RECOVERY', 'Interrupted ride retained for inspection');
                }
                engines.lifecycle.finish();
                return false;
            }
            return true;
        }
        function action(name, args, check, done, optional, onNativeReject){
            function changed(phase){
                var diagnostic = siteCheckReason || (typeof args.x === 'number' && typeof args.y === 'number' ? engines.verification.tileReason({x:args.x / 32, y:args.y / 32}, args.z === undefined ? z:args.z, id):'project validation failed');
                return name + ': site changed (' + phase + ')' + engines.roundMonitor.position(args) + ' | ' + diagnostic;
            }
            function reject(msg){
                if (optional){
                    engines.roundMonitor.event(round, 'SKIPPED', msg);
                    done(null);
                }else failure(msg);
            }
            if (!guard())return;
            var initialWork = engines.runtimeJobs.slicedRuntime && plan.kind.tracked && (name === 'ridecreate' || name === 'ridesetstatus') ? engines.workScheduler.startWork():null;
            function beforeQuery(){
                if (!guard())return;
                try{
                    siteCheckReason = null;
                    if (check){
                        if (initialWork){
                            var res = engines.workScheduler.resumeWork(initialWork, 'construction validation', check);
                            if (!res.done){
                                engines.workScheduler.buildContinuation = beforeQuery;
                                return;
                            }
                            if (!res.value){
                                reject(changed('before query'));
                                return;
                            }
                        }else if (!check()){
                            reject(changed('before query'));
                            return;
                        }
                    }
                    engines.roundMonitor.event(round, 'QUERY', name + engines.roundMonitor.position(args));
                    context.queryAction(name, args, function(q){
                        try{
                            if (!guard())return;
                            engines.roundMonitor.event(round, 'QUOTE', name + ' | ' + (engines.actionGateway.validResult(q) ? engines.roundMonitor.quoteText(q):engines.actionGateway.errorText(q)));
                            if (!engines.actionGateway.validResult(q)){
                                if(name==='trackplace'&&!plan.kind.tracked)lastNativeTrackReject=q;
                                if (onNativeReject && onNativeReject(q))return;
                                reject(name + ': ' + engines.actionGateway.errorText(q));
                                return;
                            }
                            function afterQuote(){
                                try{
                                    if (!guard())return;
                                    siteCheckReason = null;
                                    if (check && !check()){
                                        reject(changed('after native quote'));
                                        return;
                                    }
                                    var cash = park.cash, reserve = plan.finance ? engines.reserves.loanProjectReserve(engines.loanRepayment.financeSnapshot()):plan.expansionProject&&plan.expansionProject.committed?engines.reserves.financeReserve(engines.parkAnalysis.analyse()):engines.reserves.cashReserve();
                                    var cost = q.cost;
                                    if (cost === undefined && (name === 'ridecreate' || name === 'ridesetstatus' || name === 'ridesetsetting'))cost = 0;
                                    if (!park.getFlag('noMoney')){
                                        if (typeof cost !== 'number' || !Number.isSafeInteger(cost) || spent + Math.max(0, cost) > plan.budget){
                                            reject(name + ': budget');
                                            return;
                                        }
                                        if (cash - Math.max(0, cost) < reserve){
                                            if (plan.finance && !optional && name !== 'trackremove'){
                                                engines.projectCredit.fundProject(plan, Math.max(0, cost), spent, round, function(){
                                                    return alive() && (!check || check());
                                                }, function(ok, why){
                                                    if (!guard())return;
                                                    if (!ok){
                                                        reject(name + ': budget / ' + why);
                                                        return;
                                                    }
                                                    action(name, args, check, done, optional, onNativeReject);
                                                });
                                                return;
                                            }
                                            reject(name + ': cash reserve');
                                            return;
                                        }
                                    }
                                    engines.roundMonitor.event(round, 'EXECUTE', name + engines.roundMonitor.position(args));
                                    context.executeAction(name, args, function(r){
                                        try{
                                            if (epoch !== state.epoch){
                                                engines.roundMonitor.event(round, 'LATE RESULT', name + ' | ' + (engines.actionGateway.validResult(r) ? 'accepted':'rejected'));
                                                if (generation === state.generation && name === 'ridecreate' && engines.actionGateway.validResult(r) && typeof r.ride === 'number'){
                                                    state.incomplete = r.ride;
                                                    if(plan.expansionProject&&plan.expansionProject.committed)plan.expansionProject.rideId=r.ride;
                                                    engines.roundMonitor.log('Stopped after creation; inspect ride #' + r.ride);
                                                }
                                                engines.lifecycle.finish();
                                                return;
                                            }
                                            if (!engines.actionGateway.validResult(r)){
                                                if(name==='trackplace'&&!plan.kind.tracked)lastNativeTrackReject=r;
                                                if (onNativeReject && onNativeReject(r))return;
                                                reject(name + ': ' + engines.actionGateway.errorText(r));
                                                return;
                                            }
                                            state.actions++;
                                            var actual = typeof r.cost === 'number' ? r.cost:cost || 0;
                                            spent += Math.max(0, actual);
                                            if (name === 'trackplace' && activeStep && activeStep.trackIndex !== undefined && site.design){
                                                var learned = site.design.steps[activeStep.trackIndex];
                                                if (learned)engines.constructionCosts.observeTrackCost(plan.kind, learned, engines.constructionCosts.supportAt(learned, site, z), actual);
                                            }
                                            engines.roundMonitor.event(round, 'OK', name + ' | cumulative ' + engines.config.money(spent));
                                            done(r);
                                        }catch (e){
                                            reject(String(e));
                                        }
                                    });
                                }catch (e){
                                    reject(String(e));
                                }
                            }
                            if (engines.runtimeJobs.slicedRuntime && plan.kind.tracked && name === 'ridesetstatus')engines.workScheduler.buildContinuation = afterQuote; else afterQuote();
                        }catch (e){
                            reject(String(e));
                        }
                    });
                }catch (e){
                    reject(String(e));
                }
            }
            beforeQuery();
        }
        function allFree(){
            if (id === null && !engines.rideDemand.liveTypeAllowed(plan.kind, plan.budget)){
                siteCheckReason = 'ride type demand or diversity changed';
                return false;
            }
            var heightIssue=!plan.kind.tracked&&engines.buildVolume.projectSupportIssue({item:{kind:plan.kind},site:site,z:z});
            if(heightIssue){siteCheckReason='Support preflight: '+heightIssue;return false;}
            var portalConflict=engines.verification.portalConflict(site,z);
            if(portalConflict){siteCheckReason=portalConflict;return false;}
            return (plan.kind.tracked ? engines.trackGeometry.designFits(site.design, site.origin, site.dir, z, plan.kind):site.footprint.every(function(p){
                return plan.kind.flat ? engines.buildVolume.rideFootFree(p, z,plan.kind):engines.buildVolume.shopFootFree(p, z,plan.kind);
            })) && site.paths.every(function(s){
                return engines.pathGeometry.pathSpace(s.p, z, !!s.queue);
            }) && !!engines.pathGeometry.normal(site.anchor, z) && engines.verification.reusedExitsValid(site, z, true);
        }
        function addStep(name, args, check, after, optional, terrainParts, trackIndex){
            steps.push({name:name, args:args, check:check, after:after, optional:optional, terrainParts:terrainParts, trackIndex:trackIndex});
        }
        function addTrack(t, i){
            var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(t, site.dir));
            addStep('trackplace', {x:p.x * 32, y:p.y * 32, z:z + t.z, direction:(t.dir + site.dir) % 4, ride:id, trackType:t.type, rideType:plan.kind.type, brakeSpeed:t.brakeSpeed || 0, colour:t.colour || 0, seatRotation:t.seatRotation == null ? 4:t.seatRotation, trackPlaceFlags:t.flags == null ? (t.lift ? 1:0):t.flags, isFromTrackDesign:!!site.design.nativeImport}, function(){
                return engines.verification.stepParts(site, t).every(function(f){
                    var ok = (!engines.trackLibrary.stationPiece(t.type) || (engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x, f.p.y)) || {}).hasOwnership) && engines.buildVolume.trackFootAllowed(plan.kind, site.design, f.p, z + f.z, id);
                    if (!ok){
                        var ground=engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x,f.p.y)),bound=engines.topLevel.supportEnvelope(plan.kind,ground,48);
                        siteCheckReason = bound&&z+f.z>bound.max?'Support envelope: '+plan.kind.name+' Z '+(z+f.z)+' > local max '+bound.max+' at '+engines.coordinates.key(f.p):'track footprint '  + engines.coordinates.key(f.p) + ' Z ' + (z + f.z) + ' | ' + engines.verification.tileReason(f.p, z + f.z, id);}
                    return ok;
                });
            }, function(){
                return engines.verification.stepMatches(site, z, id, t);
            }, false, engines.verification.stepParts(site, t).map(function(f){
                return {p:f.p, z:z + f.z};
            }), i);
        }
        function next(){
            if (!guard())return;
            if (site.design && !accessValidated && index === site.design.steps.length){
                accessValidated = true;
                var stationIssue = engines.verification.nativeStationConflict(site, z, id);
                if (stationIssue){
                    engines.roundMonitor.event(round, 'VALIDATION FAILED', stationIssue);
                    failure('STATION VALIDATION: ' + stationIssue + ' (before access construction)');
                    return;
                }
                var conflict = site.design.nativeImport ? engines.verification.accessConflict(site,z):engines.verification.portalConflict(site,z);
                if (conflict){
                    engines.roundMonitor.event(round, 'ACCESS REPLAN', 'Completed track preserved while seeking alternate access: ' + conflict);
                    tryAlternateAccess(conflict);
                    return;
                }
            }
            if (index >= steps.length){
                completeCore();
                state.snapshot = engines.parkAnalysis.analyse();
                state.decision = 'Done: ' + plan.label;
                engines.lifecycle.finish();
                state.trace.unshift('Completed: ' + plan.kind.name + ' | cost ' + engines.config.money(spent));
                engines.roundMonitor.event(round, 'COMPLETE', plan.kind.name + ' | cost ' + engines.config.money(spent));
                engines.roundMonitor.outcome(round, 'Completed');
                engines.roundMonitor.log(state.decision + ' | spent ' + engines.config.money(spent));
                return;
            }
            var step = steps[index++], tried = {}, retries = 0, stepJournal = preflightLand[step.trackIndex] || {}, landMode = null, distinctTiles = step.terrainParts ? Object.keys(step.terrainParts.reduce(function(a, f){
                a[engines.coordinates.key(f.p)] = true;
                return a;
            }, {})).length:0, retryLimit = Math.min(80, Math.max(12, distinctTiles * 12));
            activeStep = step;
            lastNativeTrackReject = null;
            if (step.trackIndex !== undefined && site.design && !preflightFingerprints[step.trackIndex])preflightFingerprints[step.trackIndex] = engines.spatialFailures.terrainRejectFingerprint(site, z, site.design.steps[step.trackIndex], id);
            if (step.name === 'ridesetsetting'){
                if (!site.design.openTrack && !(site.design.library)){
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = next; else next();
                    return;
                }
                step.optional = false;
                if (step.args.setting === 0){
                    if (rideNow() && rideNow().mode === site.design.operatingMode){
                        later(next);
                        return;
                    }
                    step.args.value = site.design.operatingMode;
                    engines.roundMonitor.event(round, 'OPERATING MODE', engines.launchDesign.modeName(site.design.operatingMode) + '; native mode quote required');
                }
                else {
                    if (site.design.nativeImport){
                        if ([3, 12, 23, 35, 36].indexOf(site.design.operatingMode) < 0 || !Number.isInteger(site.design.operationSetting)){
                            later(next);
                            return;
                        }
                        step.args.value = site.design.operationSetting;
                    }else{
                        if (!site.design.openTrack || [3, 23, 35, 36].indexOf(site.design.operatingMode) < 0){
                            later(next);
                            return;
                        }
                        step.args.value = site.design.launchSpeed;
                    }
                    engines.roundMonitor.event(round, 'OPERATING MODE', 'Native operation setting ' + step.args.value);
                }
            }
            function later(fn){
                if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = fn; else fn();
            }
            function done(r){
                if (step.after && !step.after(r)){
                    failure(step.name + ': verification failed');
                    return;
                }
                if (step.after)engines.roundMonitor.event(round, 'VERIFIED', step.name);
                if (step.trackIndex !== undefined)builtLand[step.trackIndex] = stepJournal;
                later(next);
            }
            function rethink(result){
                if (step.trackIndex === undefined || preflightEdited || site.design.openTrack || site.design.steps.some(function(t){
                    return t.diagonalTransition;
                }) || plan.kind.importOnly || plan.kind.dynamicNative || site.design.library && (site.design.nativeImport || state.trackSource === 1 || site.design.steps.some(function(t){
                    return t.diagonal;
                })) || reroutes >= 6 || !rideNow() || rideNow().status !== 'closed' || step.trackIndex < site.design.station || engines.verification.stepMatches(site, z, id, site.design.steps[step.trackIndex]))return false;
                // Do not route around unrelated errors (money, research, unsupported pieces, etc.).
                if (!engines.trackTerrain.trackLandError(result) && !/obstruct|collision|in the way|intersect|already|in de weg|bezet|bots|kruis/i.test(engines.actionGateway.errorText(result)))return false;
                reroutes++;
                avoid = avoid.concat(step.terrainParts);
                engines.roundMonitor.event(round, 'REROUTE', 'Try reconnecting the unfinished circuit at step ' + step.trackIndex);
                restoreLand(stepJournal, function(ok, skip){
                    if (!guard())return;
                    if (skip){
                        failure('Could not restore abandoned track attempt');
                        return;
                    }
                    var at = step.trackIndex, alternate = null, remove = [], wideTried = false;
                    // Try increasingly deep backtracking. The temporary map is used only for planning.
                    // The station stays intact; all real removals are native-query guarded.
                    var originalAt = at, virtual = {}, back = 0, limit = plan.kind.advanced ? at - site.design.station:Math.min(at - site.design.station, 12);
                    function search(fn){
                        var saved = engines.mapSurvey.tileCache;
                        engines.mapSurvey.tileCache = Object.assign({}, virtual);
                        try{
                            return fn();
                        }finally{
                            engines.mapSurvey.tileCache = saved;
                        }
                    }
                    function reconnect(minJoin, wide, done){
                        if (!engines.runtimeJobs.slicedRuntime){
                            alternate = search(function(){
                                return engines.trackDetour.alternateTrackRoute(site, z, plan.kind, at, avoid, minJoin, wide);
                            });
                            done();
                            return;
                        }
                        var work = engines.workScheduler.startWork();
                        function part(){
                            if (!guard())return;
                            try{
                                var res = engines.workScheduler.resumeWork(work, 'track reconnect', function(){
                                    return search(function(){
                                        return engines.trackDetour.alternateTrackRoute(site, z, plan.kind, at, avoid, minJoin, wide);
                                    });
                                });
                                if (!res.done){
                                    later(part);
                                    return;
                                }
                                alternate = res.value;
                                later(done);
                            }catch (e){
                                failure('Reconnect search failed: ' + String(e));
                            }
                        }
                        later(part);
                    }
                    function tryLaunch(){
                        if (alternate || at !== site.design.station || !engines.launchDesign.launchEligible(plan.kind))return;
                        alternate = search(function(){
                            return engines.launchDesign.launchAlternatives(plan.kind, site.design.station).filter(function(d){
                                return d.operatingMode === engines.launchDesign.LAUNCH_MODE && d.steps.slice(0, at).every(function(t, i){
                                    var old = site.design.steps[i];
                                    return old.type === t.type && old.x === t.x && old.y === t.y && old.z === t.z && old.dir === t.dir;
                                }) && d.steps.slice(at).every(function(t){
                                    return engines.verification.stepParts(site, t).every(function(f){
                                        return engines.buildVolume.trackPartFree(f.p, z + f.z,undefined,plan.kind) && !site.paths.some(function(p){
                                            return engines.coordinates.same(p.p, f.p);
                                        }) && (!site.en || !engines.coordinates.same(site.en, f.p)) && (!site.ex || !engines.coordinates.same(site.ex, f.p)) && !avoid.some(function(b){
                                            return engines.coordinates.same(b.p, f.p) && Math.abs(b.z - z - f.z) < 48;
                                        });
                                    });
                                });
                            })[0];
                        });
                        if (alternate)engines.roundMonitor.event(round, 'REROUTE', 'Switch to native powered launch instead of closing the circuit');
                    }
                    function attempt(){
                        if (!guard())return;
                        if (alternate){
                            apply();
                            return;
                        }
                        if (back === 0 && plan.kind.advanced && !wideTried){
                            wideTried = true;
                            reconnect(originalAt + 1, true, attempt);
                            return;
                        }
                        if (back >= limit){
                            tryLaunch();
                            if (alternate){
                                apply();
                                return;
                            }
                            failure('No safe reconnecting route after ' + engines.actionGateway.errorText(result) + '; searched ' + back + ' own pieces');
                            return;
                        }
                        back++;
                        var t = site.design.steps[originalAt - back], a = search(function(){
                            var retreat = engines.preparationPlanner.retreatParts(site, z, id, t);
                            if (retreat)retreat.matches.forEach(function(m){
                                virtual[engines.coordinates.key(m.p)] = engines.mapSurvey.elements(m.p.x, m.p.y).filter(function(e){
                                    return e !== m.e;
                                });
                            });
                            return retreat;
                        });
                        if (!a){
                            failure('No safe reconnecting route; protected track boundary');
                            return;
                        }
                        a.index = originalAt - back;
                        a.t = t;
                        remove.push(a);
                        at = originalAt - back;
                        function afterReconnect(){
                            if (!guard())return;
                            tryLaunch();
                            if (alternate)apply(); else later(attempt);
                        }
                        if (back <= 8 || back % 6 === 0 || back === limit)reconnect(originalAt + 1, back > 4 && plan.kind.advanced, afterReconnect); else afterReconnect();
                    }
                    function apply(){
                        function resume(){
                            var tail = steps.slice(index).filter(function(t){
                                return t.trackIndex === undefined;
                            });
                            Object.keys(preflightFingerprints).forEach(function(k){
                                if ( + k >= at)delete preflightFingerprints[k];
                            });
                            site.design = alternate;
                            site.footprint = alternate.foot.map(function(f){
                                return engines.coordinates.translated(site.origin, engines.coordinates.rotate(f, site.dir));
                            });
                            steps = steps.slice(0, at);
                            index = at;
                            alternate.steps.slice(at).forEach(function(t, i){
                                addTrack(t, at + i);
                            });
                            steps = steps.concat(tail);
                            engines.roundMonitor.event(round, 'REROUTE VERIFIED', 'Alternative planned; resume visible build ' + (alternate.openTrack ? 'as powered launch':'toward existing station'));
                            later(next);
                        }
                        function retreat(){
                            if (!guard())return;
                            if (!remove.length){
                                resume();
                                return;
                            }
                            var a = remove.shift(), args = {x:a.p.x * 32, y:a.p.y * 32, z:a.z, direction:a.dir, trackType:a.type, sequence:0};
                            function safe(){
                                var r = rideNow();
                                return !!r && r.status === 'closed' && r.type === plan.kind.type && engines.rideQuality.emptyRide(r) && !!engines.preparationPlanner.retreatParts(site, z, id, a.t);
                            }
                            action('trackremove', args, safe, function(){
                                if (a.matches.some(function(m){
                                    return engines.mapSurvey.elements(m.p.x, m.p.y).some(function(e){
                                        return e.type === 'track' && e.ride === id && e.baseZ === m.z && e.trackType === a.type && e.direction === a.dir && !e.isGhost;
                                    });
                                })){
                                    failure('Backtrack removal not verified');
                                    return;
                                }
                                engines.roundMonitor.event(round, 'REROUTE RETREAT', 'Removed verified unfinished piece ' + a.type + ' at ' + engines.coordinates.key(a.p));
                                var j = builtLand[a.index] || {};
                                delete builtLand[a.index];
                                restoreLand(j, function(ok, skip){
                                    if (skip){
                                        failure('Backtrack terrain restoration incomplete');
                                        return;
                                    }
                                    later(retreat);
                                });
                            });
                        }
                        retreat();
                    }
                    reconnect(undefined, false, attempt);
                });
                return true;
            }
            function place(){
                if (step.terrainParts && !step.check()){
                    if (rethink({error:1, errorMessage:'Track collision or occupied volume'}))return;
                }
                action(step.name, step.args, step.check, done, step.optional, step.terrainParts ? recoverLand:null);
            }
            function recoverLand(result){
                if (step.name === 'trackplace')lastNativeTrackReject = result;
                if (engines.buildVolume.waterOnlyTrack(plan.kind) || !engines.trackTerrain.trackStructuralError(result))return rethink(result);
                if (!state.terrainWork || state.profile === 0 || retries >= retryLimit || landChanges >= landLimit){
                    engines.roundMonitor.event(round, 'TERRAIN BLOCKED', 'Landscape disabled or retry limit | ' + retries + '/' + retryLimit + ' step, ' + landChanges + '/' + landLimit + ' project');
                    return rethink(result);
                }
                // If a track action partially changed the map, never start editing its footprint.
                if (!step.check() || !rideNow() || rideNow().status !== 'closed')return rethink(result);
                var candidates = engines.trackTerrain.trackLandCandidates(step.terrainParts, z, id, tried, landMode, engines.trackTerrain.mixedGroundError(result),engines.trackTerrain.trackSupportError(result)).filter(function(c){
                    return !engines.verification.reservedAccess(site, c.p);
                });
                if (!candidates.length){
                    engines.roundMonitor.event(round, 'TERRAIN BLOCKED', 'No safe terrain change for ' + engines.roundMonitor.position(step.args) + ' | ' + retries + '/' + retryLimit + ' attempts, ' + landChanges + '/' + landLimit + ' project edits');
                    return rethink(result);
                }
                // A native piece may not straddle the terrain. Continue toward one coherent side
                // for its whole footprint before trying the other side.
                if (distinctTiles > 1 && landMode && candidates[0].mode !== landMode){
                    engines.roundMonitor.event(round, 'TERRAIN STRATEGY', 'Switch ' + landMode + ' -> ' + candidates[0].mode + ' after checking complete footprint');
                }
                landMode = candidates[0].mode;
                var c = candidates[0];
                tried[c.tag] = true;
                retries++;
                engines.roundMonitor.event(round, 'TERRAIN', 'Track rejected: ' + engines.actionGateway.errorText(result) + ' | ' + c.mode + ' ' + engines.coordinates.key(c.p) + ' Z ' + c.oldZ + ' -> ' + c.z);
                function safe(){
                    var g = engines.mapSurvey.surface(engines.mapSurvey.elements(c.p.x, c.p.y));
                    return engines.trackTerrain.trackLandSafe(c.p, id) && g && g.baseZ === c.oldZ && g.slope === c.oldSlope && !!rideNow() && rideNow().status === 'closed' && step.check();
                }
                function edit(){
                    action('landsetheight', {x:c.p.x * 32, y:c.p.y * 32, height:c.z / 8, style:0}, safe, function(){
                        var k = engines.coordinates.key(c.p), actual = liveLand(c.p), before = {z:c.oldZ, slope:c.oldSlope};
                        if (actual && !sameLand(actual, before)){
                            if (!landJournal[k])landJournal[k] = {p:c.p, before:before, last:actual}; else landJournal[k].last = actual;
                            terrainJob=engines.terrainRecovery.capture(terrainJob,id,landJournal[k],before);
                            if (!stepJournal[k])stepJournal[k] = {p:c.p, before:before, last:actual}; else stepJournal[k].last = actual;
                        }
                        if (!sameLand(actual, {z:c.z, slope:0})){
                            engines.roundMonitor.event(round, 'TERRAIN NOT VERIFIED', k + ' | native height/slope did not match; retry track without assuming edit');
                            if (actual && !sameLand(actual, before))landChanges++;
                            later(place);
                            return;
                        }
                        landChanges++;
                        engines.roundMonitor.event(round, 'TERRAIN VERIFIED', engines.coordinates.key(c.p) + ' Z ' + c.oldZ + ' -> ' + c.z + '; retry same track');
                        later(place);
                    }, false, function(r){
                        engines.roundMonitor.event(round, 'TERRAIN REJECTED', engines.actionGateway.errorText(r));
                        later(place);
                        return true;
                    });
                }
                later(edit);
                return true;
            }
            place();
        }
        function addAfterTrackSteps(){
            // Main-path extensions first, then entrances, then queue/exit links.
            function pathStep(s){
                addStep('footpathplace', engines.pathGeometry.pathArgs(s.p, z, s.m), function(){
                    // The planned entrance is allowed beside this link, no foreign access or extra paths.
                    if (!engines.pathGeometry.pathSpace(s.p, z, !!s.queue)){
                        siteCheckReason = 'path tile unavailable ' + engines.coordinates.key(s.p) + ' | ' + engines.verification.tileReason(s.p, z, id);
                        return false;
                    }
                    if (!(engines.pathGeometry.normal(s.prev, z) || (s.queue && engines.pathGeometry.pathElement(s.prev, z) && engines.pathGeometry.pathElement(s.prev, z).isQueue))){
                        siteCheckReason = 'previous path not connected at ' + engines.coordinates.key(s.prev);
                        return false;
                    }
                    for (var d = 0; d < 4; d++){
                        var n = engines.coordinates.add(s.p, d);
                        if (!engines.coordinates.same(n, s.prev) && engines.pathGeometry.hasAnyPath(n, z)){
                            siteCheckReason = 'unplanned adjacent path ' + engines.coordinates.key(n);
                            return false;
                        }
                        if (engines.mapSurvey.elements(n.x, n.y).some(function(e){
                            return e.type === 'entrance' && e.ride !== id && Math.abs(e.baseZ - z) < 16;
                        })){
                            siteCheckReason = 'foreign entrance beside path ' + engines.coordinates.key(n);
                            return false;
                        }
                    }
                    for (var dx = - 1; dx <= 0; dx++)for (var dy = - 1; dy <= 0; dy++){
                        var count = 0;
                        for (var ix = 0; ix < 2; ix++)for (var iy = 0; iy < 2; iy++){
                            var t = {x:s.p.x + dx + ix, y:s.p.y + dy + iy};
                            if (engines.coordinates.same(t, s.p) || engines.pathGeometry.hasAnyPath(t, z))count++;
                        }
                        if (count === 4)return false;
                    }
                    return true;
                }, function(){
                    state.built++;
                    var e = engines.pathGeometry.pathElement(s.p, z);
                    if (e && e.isQueue === !!s.queue)engines.assetOwnership.recordPath(s.p, z, id, e);
                    return !!e && e.isQueue === !!s.queue && engines.pathGeometry.linked(s.prev, s.p, s.d, z);
                });
            }
            if (plan.kind.flat){
                site.paths.slice(0, site.preCount).forEach(pathStep);
                var accessPairs = site.portals || [{station:0, en:site.en, ex:site.ex, entranceDir:site.entranceDir, exitDir:site.exitDir, queue:site.queue, exit:site.exit}];
                accessPairs.forEach(function(pair){
                    [pair.en, pair.ex].forEach(function(p, i){
                        var inward = i ? pair.exitDir:pair.entranceDir, args = {x:p.x * 32, y:p.y * 32, direction:inward, ride:id, station:pair.station, isExit:!!i};
                        addStep('rideentranceexitplace', args, function(){
                            var at = engines.coordinates.add(p, inward), elementsAt = engines.mapSurvey.elements(at.x, at.y), stationTrack = elementsAt.filter(function(e){
                                return e.type === 'track' && e.ride === id && e.baseZ === z && engines.trackLibrary.stationPiece(e.trackType) && typeof e.station === 'number';
                            })[0];
                            if (stationTrack)args.station = stationTrack.station;
                            var issue=engines.buildVolume.portalIssue(p,z,!!i);
                            if(issue)siteCheckReason=issue;
                            return !issue;
                        }, function(){
                            return engines.verification.ownEntrance(p, z, id);
                        });
                    });
                });
                site.paths.slice(site.preCount).forEach(pathStep);
            }else site.paths.forEach(pathStep);
            var testing = plan.kind.tracked && state.selfReview;
            // Deferred mode step: the design may change during visible construction.
            if (plan.kind.tracked){
                function modeSafe(){
                    var r = rideNow();
                    return !!r && r.status === 'closed' && engines.rideQuality.emptyRide(r);
                }
                addStep('ridesetsetting', {ride:id, setting:0, value:engines.launchDesign.LAUNCH_MODE}, modeSafe, function(){
                    var r = rideNow();
                    return !!r && r.mode === site.design.operatingMode;
                }, true);
                addStep('ridesetsetting', {ride:id, setting:4, value:14}, modeSafe, null, true);
            }
            addStep('ridesetstatus', {ride:id, status:testing ? 2:1}, function(){
                if (!(plan.kind.tracked ? engines.verification.verifyBuiltParts(site, z, id):site.footprint.every(function(p){
                    return engines.verification.ownTrack(p, z, id);
                }))) {
                    siteCheckReason = 'missing own track in planned footprint';
                    engines.roundMonitor.event(round, 'VALIDATION FAILED', siteCheckReason);
                    return false;
                }
                var stationIssue = engines.verification.nativeStationConflict(site, z, id);
                if (stationIssue){
                    siteCheckReason = stationIssue;
                    engines.roundMonitor.event(round, 'VALIDATION FAILED', siteCheckReason);
                    return false;
                }
                if (!site.paths.every(function(s){
                    var e = engines.pathGeometry.pathElement(s.p, z);
                    return !!e && e.isQueue === !!s.queue && engines.pathGeometry.linked(s.prev, s.p, s.d, z);
                })){
                    siteCheckReason = 'path or queue linkage changed';
                    engines.roundMonitor.event(round, 'VALIDATION FAILED', siteCheckReason);
                    return false;
                }
                if (plan.kind.tracked && !engines.verification.verifyCircuit(site, z, id)){
                    siteCheckReason = 'TrackIterator: circuit could not be verified at map ' + (site.origin.x * 32) + ',' + (site.origin.y * 32);
                    engines.roundMonitor.event(round, 'VALIDATION FAILED', siteCheckReason);
                    return false;
                }
                if (plan.kind.flat){
                    var pairs = site.portals || [{en:site.en, ex:site.ex, queue:site.queue, exit:site.exit, entranceDir:site.faceDir, exitDir:site.exitDir}];
                    var ok = pairs.every(function(p){
                        var qe = engines.pathGeometry.pathElement(p.queue, z);
                        return !!engines.pathGeometry.normal(p.exit, z) && engines.verification.ownEntrance(p.en, z, id) && engines.verification.ownEntrance(p.ex, z, id) && !!qe && qe.isQueue && qe.ride === id && engines.verification.access(p.queue, p.entranceDir, z) && engines.verification.access(p.exit, p.exitDir, z);
                    });
                    if (!ok || !engines.verification.reusedExitsValid(site, z, true)){
                        siteCheckReason = 'entrance, exit or assigned queue connection invalid';
                        engines.roundMonitor.event(round, 'VALIDATION FAILED', siteCheckReason);
                        return false;
                    }
                    return true;
                }
                var reachable = engines.verification.access(site.face, site.faceDir, z);
                if (!reachable){
                    siteCheckReason = "shop access edge missing at " + engines.coordinates.key(site.face);
                    engines.roundMonitor.event(round, "VALIDATION FAILED", siteCheckReason);
                }
                return reachable;
            }, function(){
                var r = rideNow();
                if (r && r.status === (testing ? 'testing':'open')){
                    completeCore();
                    return true;
                }
                return false;
            });
            if (plan.kind.tracked && plan.decor){
                var obj = plan.decor;
                site.design.decor.slice(0, 3).forEach(function(t){
                    var p = engines.coordinates.translated(site.origin, engines.coordinates.rotate(t, site.dir));
                    if (!engines.pathGeometry.empty(p, z) || engines.coordinates.contains(site.footprint, p) || site.paths.some(function(q){
                        return engines.coordinates.same(q.p, p);
                    }) || engines.coordinates.same(p, site.en) || engines.coordinates.same(p, site.ex))return;
                    addStep('smallsceneryplace', {x:p.x * 32, y:p.y * 32, z:z, direction:0, object:obj.index, quadrant:0, primaryColour:0, secondaryColour:0, tertiaryColour:0}, function(){
                        return engines.pathGeometry.empty(p, z);
                    }, null, true);
                });
            }
        }
        function tryAlternateAccess(originalConflict){
            engines.rideAccess.connectionCache = {};
            var root = site.anchor, a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, z);
            if (!a){
                failure('ACCESS BLOCKED: ' + originalConflict + ' | original normal path missing');
                return;
            }
            var tasks = engines.siteSearch.siteTasks(root, a, engines.config.accessProfile(state.profile,park.guests,state.spaceMisses,map.size), true, false), at = 0, work = null, connections = {};
            function pass(){
                if (!guard())return;
                var chosen = null;
                for (var n = 0; n < (engines.runtimeJobs.slicedRuntime ? 1:tasks.length) && at < tasks.length && !chosen; n++){
                    var t = tasks[at];
                    engines.designCache.activeDesign = site.design;
                    engines.rideAccess.accessReplan = {origin:site.origin, dir:site.dir, id:id};
                    try{
                        if (engines.runtimeJobs.slicedRuntime){
                            if (!work)work = engines.workScheduler.startWork();
                            engines.rideAccess.connectionCache = connections;
                            engines.mapSurvey.tileCache = {};
                            var result = engines.workScheduler.resumeWork(work, 'alternate access', function(){
                                return engines.siteSearch.sites(plan.kind, t.anchor, t.d, a, engines.config.accessProfile(state.profile,park.guests,state.spaceMisses,map.size), root, t.trunk);
                            });
                            if (!result.done)break;
                            var ss = result.value;
                            work = null;
                        }else var ss = engines.siteSearch.sites(plan.kind, t.anchor, t.d, a, engines.config.accessProfile(state.profile,park.guests,state.spaceMisses,map.size), root, t.trunk);
                        at++;
                        chosen = ss.filter(function(s){
                            return !engines.verification.accessConflict(s, z) && !engines.verification.nativeStationConflict(Object.assign({}, s, {design:site.design}), z, id);
                        })[0] || null;
                    }
                    finally{
                        engines.designCache.activeDesign = null;
                        engines.rideAccess.accessReplan = null;
                        engines.rideAccess.connectionCache = {};
                        engines.mapSurvey.tileCache = null;
                    }
                }
                if (chosen){
                    chosen.design = site.design;
                    site = chosen;
                    plan.site = chosen;
                    steps = steps.slice(0, index);
                    addAfterTrackSteps();
                    engines.roundMonitor.event(round, 'ACCESS REPLAN VERIFIED', 'New entrance, exit and paths for same ride #' + id);
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = next; else next();
                    return;
                }
                if (at < tasks.length){
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = pass; else pass();
                    return;
                }
                failure('ACCESS BLOCKED: ' + originalConflict + ' | no alternate access to completed station');
            }
            pass();
        }
        function prepareNativeTrack(done){
            if (!plan.kind.tracked || engines.buildVolume.waterOnlyTrack(plan.kind)){
                done();
                return;
            }
            var trackSteps = steps.filter(function(t){
                return t.trackIndex !== undefined;
            });
            function candidate(step, tried, mode, q){
                return engines.trackTerrain.trackLandCandidates(step.terrainParts, z, id, tried, mode, engines.trackTerrain.mixedGroundError(q),engines.trackTerrain.trackSupportError(q)).filter(function(c){
                    return !engines.verification.reservedAccess(site, c.p);
                });
            }
            engines.terrainPreflight.runTerrainPreflight(trackSteps, {
                active:guard, schedule:function(fn){
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = fn; else fn();
                }, progress:function(msg){
                    state.decision = msg;
                    engines.roundMonitor.outcome(round, msg);
                },
                quote:function(step, cb){
                    activeStep = step;
                    lastNativeTrackReject = null;
                    if (!preflightFingerprints[step.trackIndex])preflightFingerprints[step.trackIndex] = engines.spatialFailures.terrainRejectFingerprint(site, z, site.design.steps[step.trackIndex], id);
                    if (!step.check()){
                        failure('Site changed before terrain preflight');
                        return;
                    }
                    try{
                        context.queryAction('trackplace', step.args, function(q){
                            if (!guard())return;
                            if (!engines.actionGateway.validResult(q) && engines.trackTerrain.trackStructuralError(q)){
                                lastNativeTrackReject = q;
                                engines.roundMonitor.event(round, engines.trackTerrain.trackSupportError(q) ? 'SUPPORT PREFLIGHT':'TERRAIN PREFLIGHT', engines.roundMonitor.position(step.args) + ' | ' + engines.actionGateway.errorText(q));
                            }
                            cb(q);
                        });
                    }catch (e){
                        failure('Terrain preflight query failed: ' + String(e));
                    }
                },
                candidates:candidate,
                fail:function(step, q, reason){
                    activeStep = step;
                    lastNativeTrackReject = q;
                    if (engines.trackTerrain.trackLandError(q) && step.terrainParts.some(function(f){
                        return engines.trackTerrain.trackLandStructureSafe(f.p, id) && !engines.trackTerrain.terrainSafe(f.p);
                    }))reason += ' (temporary occupancy)';
                    failure('trackplace: ' + engines.actionGateway.errorText(q) + ' | terrain preflight: ' + reason);
                },
                edit:function(step, c, cb){
                    var k = engines.coordinates.key(c.p), before = {z:c.oldZ, slope:c.oldSlope};
                    function safe(){
                        return guard() && engines.trackTerrain.trackLandSafe(c.p, id) && !engines.verification.reservedAccess(site, c.p) && sameLand(liveLand(c.p), before) && !!rideNow() && rideNow().status === 'closed' && step.check();
                    }
                    engines.roundMonitor.event(round, 'TERRAIN PREPARE', k + ' Z ' + c.oldZ + ' -> ' + c.z + ' | before placing track');
                    action('landsetheight', {x:c.p.x * 32, y:c.p.y * 32, height:c.z / 8, style:0}, safe, function(){
                        var actual = liveLand(c.p), changed = actual && !sameLand(actual, before);
                        if (changed){
                            preflightEdited = true;
                            landChanges++;
                            var j = preflightLand[step.trackIndex] || (preflightLand[step.trackIndex] = {});
                            if (!j[k])j[k] = {p:c.p, before:before, last:actual}; else j[k].last = actual;
                            if (!landJournal[k])landJournal[k] = {p:c.p, before:before, last:actual}; else landJournal[k].last = actual;
                            terrainJob=engines.terrainRecovery.capture(terrainJob,id,landJournal[k],before);
                            engines.roundMonitor.event(round, 'TERRAIN PREP VERIFIED', k + ' | ' + actual.z + ' slope ' + actual.slope);
                        }
                        cb(!!changed);
                    }, false, function(r){
                        engines.roundMonitor.event(round, 'TERRAIN PREP REJECTED', engines.actionGateway.errorText(r));
                        cb(false);
                        return true;
                    });
                },
                done:function(probes, edits){
                    activeStep = null;
                    lastNativeTrackReject = null;
                    engines.roundMonitor.event(round, 'TRACK PREFLIGHT DONE', probes + ' track queries including supports over water | ' + edits + ' verified changes | normal native build now begins');
                    done();
                }
            });
        }
        function beginBuild(){
            if (!guard())return;
            if (!allFree()){
                failure('Site changed before construction / financing');
                return;
            }
            action('ridecreate', plan.args, allFree, function(result){
                // Count a native creation, not the mere plan or rejected quote.
                if (plan.kind.flat && typeof result.ride === 'number'){
                    engines.rideQuota.consumeAttempt(plan.kind);
                    attemptMonth = date.monthsElapsed;
                }
                if (typeof result.ride !== 'number'){
                    engines.roundMonitor.event(round, 'FAILED', 'No ride ID returned');
                    engines.roundMonitor.outcome(round, 'Failed');
                    engines.lifecycle.finish();
                    engines.lifecycle.stop('ridecreate returned no ride ID; inspect park.');
                    return;
                }
                id = result.ride;
                if(plan.expansionProject&&plan.expansionProject.committed){plan.expansionProject.rideId=id;engines.parkStorage.persistPark();}
                state.incomplete = id;
                engines.roundMonitor.event(round, 'RIDE ID', '#' + id);
                if (site.design && site.design.library)engines.roundMonitor.event(round, 'DESIGN', 'Local ' + site.design.librarySource + ' / ' + site.design.libraryName);
                if (site.design && site.design.openTrack)engines.roundMonitor.event(round, 'DESIGN', 'Open ' + engines.launchDesign.modeName(site.design.operatingMode) + '; ' + site.design.steps.length + ' track pieces; mode ' + site.design.operatingMode);
                engines.roundMonitor.log('Building ' + plan.kind.name + ' #' + id);
                if (plan.kind.tracked){
                    site.design.steps.forEach(addTrack);
                }else{
                    addStep('trackplace', {x:site.origin.x * 32, y:site.origin.y * 32, z:z, direction:site.dir, ride:id, trackType:plan.kind.piece, rideType:plan.kind.type, brakeSpeed:0, colour:0, seatRotation:4, trackPlaceFlags:0, isFromTrackDesign:false}, function(){
                        return site.footprint.every(function(p){
                            return plan.kind.flat ? engines.buildVolume.rideFootFree(p, z,plan.kind):engines.buildVolume.shopFootFree(p, z,plan.kind);
                        });
                    }, function(){
                        return site.footprint.every(function(p){
                            return engines.verification.ownTrack(p, z, id);
                        });
                    });
                }
                addAfterTrackSteps();
                function startTrack(){
                    if (site.design && site.design.openTrack && site.design.operatingMode === engines.launchDesign.REVERSE_MODE){
                        action('ridesetsetting', {ride:id, setting:0, value:engines.launchDesign.REVERSE_MODE}, function(){
                            var r = rideNow();
                            return !!r && r.status === 'closed' && engines.rideQuality.emptyRide(r);
                        }, function(){
                            if (!rideNow() || rideNow().mode !== engines.launchDesign.REVERSE_MODE){
                                failure('Reverse mode not verified');
                                return;
                            }
                            if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = next; else next();
                        });
                    }else if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = next; else next();
                }
                prepareNativeTrack(function(){
                    var issue=engines.verification.portalConflict(site,z);
                    if(issue){failure('Site changed after terrain preparation: '+issue);return;}
                    if (plan.kind.tracked && plan.finance && !park.getFlag('noMoney')){
                        var needed = Math.max(0, plan.finance.estimate - spent);
                        engines.projectCredit.fundProject(plan, needed, spent, round, function(){
                            return alive() && allFree();
                        }, function(ok, why){
                            if (!guard())return;
                            if (!ok){
                                failure('Project funding deferred after preflight: ' + why);
                                return;
                            }
                            startTrack();
                        });
                    }else startTrack();
                });
            });
        }
        if (!plan.kind.tracked && plan.finance && !park.getFlag('noMoney')){
            if (!allFree()){
                failure('Site changed before financing');
                return;
            }
            engines.projectCredit.fundProject(plan, plan.finance.estimate, 0, round, function(){
                return alive() && allFree();
            }, function(ok, why){
                if (!guard())return;
                if (!ok){
                    failure('Project funding deferred: ' + why);
                    return;
                }
                beginBuild();
            });
        }else beginBuild();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runConstruction: runConstruction
    });
}
