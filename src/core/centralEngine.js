/*
 * Autonomous Park AI v0.22.0 – core/centralEngine
 * Central orchestration of decision cycles and scheduled automation.
 * Explicit dependencies: actionGateway, adaptiveQueue, backgroundScheduler, config, constructionExecutor, decision, designCache, expansionExecutor, growthPolicy, guestStatistics, incidentRecovery, inventory, knowledgeWindow, landPurchaseExecutor, landSearchState, libraryJobs, lifecycle, liveRideObserver, loanRepayment, mainWindow, maintenanceExecutor, maintenancePlanner, mapSurvey, marketing, moduleSettings, networkExpansion, parkAnalysis, parkHeatmap, parkState, parkStorage, preparationExecutor, preventiveMaintenance, pricing, renovationLearning, reserves, rideQuota, roundMonitor, runtimeJobs, scenario, spaceAtlas, staffing, terrainRecovery, throughputAnalysis, trackObserver, trainingAcademy, updateCheck, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createCentralEngineMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state, pendingCompletion=null, parked=null;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function dispatch(plan){
        if(!engines.scenarioLearning.allowed(plan)){engines.roundMonitor.log('Blocked by scenario operation mode: '+plan.label);engines.lifecycle.finish();return;}
        engines.engineCoordinator.consumeBuild(plan);
        engines.learningAccess.begin(plan);
        if (plan.recovery) engines.incidentRecovery.run(plan); else if(plan.queueResize)engines.adaptiveQueue.run(plan); else if(plan.preventive)engines.preventiveMaintenance.run(plan); else if (plan.maintenance) engines.maintenanceExecutor.runMaintenance(plan); else if (plan.construction) engines.constructionExecutor.runConstruction(plan); else if (plan.expansion) engines.expansionExecutor.runExpansion(plan); else if (plan.preparation) engines.preparationExecutor.runPreparation(plan); else if (plan.landPurchase) engines.landPurchaseExecutor.runLandPurchase(plan); else if (plan.pricing) engines.pricing.runPriceAction(plan); else if (plan.marketing) engines.marketing.runMarketing(plan); else engines.actionGateway.execute(plan);
        if(!state.busy)engines.learningAccess.finish();
    }

    // Suspend only read-only foreground work. A management interlude uses the
    // same report and native transaction lock, never a competing native action.
    function serviceInterlude(entry){
        var p=pendingCompletion, q=engines.workScheduler.planningContinuation;
        if(!p||parked||!q||!entry||!engines.engineCoordinator.allowed(entry.plan)||
            p.epoch!==state.epoch||p.generation!==state.generation||engines.workScheduler.buildContinuation||
            engines.workScheduler.planningWork||state.dry||!state.running)return false;
        parked={pending:p,continuation:q,trace:state.trace,buildNote:state.buildNote,started:date.ticksElapsed};
        engines.workScheduler.planningContinuation=null;
        engines.progressWatchdog.completed();
        state.busy=false;
        state.trace=(entry.trace||[]).slice();
        state.snapshot=engines.parkAnalysis.analyse();
        engines.engineCoordinator.dispatched(entry.lane||entry.plan.action);
        engines.roundMonitor.event(p.round,'SERVICE INTERLUDE',entry.plan.label+' | foreground checkpoint retained');
        engines.roundMonitor.outcome(p.round,'Service: '+(entry.lane||entry.plan.action));
        state.decision='Service: '+entry.plan.label;
        try{dispatch(entry.plan);}
        catch(e){engines.lifecycle.fail(e);}
        return true;
    }

    function cancelSuspended(reason){
        if(!parked)return;
        var p=parked.pending;
        if(p.round&&p.generation===state.generation){
            p.round.choice='Stopped proposal';
            engines.roundMonitor.event(p.round,'SERVICE CANCEL',reason);
            engines.roundMonitor.outcome(p.round,'Stopped / interrupted');
        }
        parked=null;pendingCompletion=null;
    }

    function resumeSuspended(){
        if(!parked)return false;
        var saved=parked,p=saved.pending;
        if(p.epoch!==state.epoch||p.generation!==state.generation||!state.running){cancelSuspended('Park or automation changed');return false;}
        if(state.busy||engines.workScheduler.buildContinuation)return false;
        parked=null;pendingCompletion=p;
        p.pausedTicks=(p.pausedTicks||0)+Math.max(0,date.ticksElapsed-saved.started);
        p.serviceSinceSlice=true;
        state.trace=saved.trace;
        state.buildNote=saved.buildNote;
        state.snapshot=engines.parkAnalysis.analyse();
        engines.workScheduler.planningContinuation=saved.continuation;
        engines.progressWatchdog.scheduled();
        state.busy=true;
        p.round.choice='Pending';
        engines.roundMonitor.event(p.round,'SERVICE RESUME','Resumed the same search checkpoint');
        engines.roundMonitor.outcome(p.round,'Searching sites');
        state.decision=state.buildNote;
        return true;
    }

    function cycle(manual, reviewOnly, preplanned) {
        if (parked || state.busy || !engines.lifecycle.supported() || engines.trainingAcademy.active()) return;
        if (!manual && engines.scenario.scenarioObjective().status === 'failed'){
            engines.lifecycle.stop('Scenario failed: automation stopped.');
            return;
        }
        try {
            pendingCompletion=null;
            engines.parkStorage.restorePark();
            state.snapshot = engines.parkAnalysis.analyse();
            state.cycles++;
            var round = engines.roundMonitor.beginRound(state.snapshot, manual);
            var plan, epoch = state.epoch, generation = state.generation;
            function completedPlan(plan){
                if (epoch !== state.epoch || generation !== state.generation)return;
                pendingCompletion=null;
                state.snapshot=engines.parkAnalysis.analyse();
                engines.progressWatchdog.completed();
                state.busy = false;
                round.choice = plan ? plan.label:'No action';
                round.decision = [engines.scenario.scenarioText(state.snapshot), engines.moduleSettings.modulesText(), engines.rideQuota.quotaText(), engines.inventory.catalogNote, 'Pending test recovery: ' + Object.keys(state.ownedRides).filter(function(k){
                    var a = state.ownedRides[k];
                    return !!(a.failureObserved || a.retire || a.repairAwait || a.repairJournal);
                }).length, 'Registered AI track rides: ' + Object.keys(state.ownedRides).length, state.budgetNote, state.researchNote].concat(state.trace);
                var incidents=engines.incidentRecovery.summary();if(incidents)round.decision.unshift(incidents);
                var renovations=engines.renovationLearning.summary();if(renovations)round.decision.unshift(renovations);
                var queueStatus=engines.adaptiveQueue.summary();if(queueStatus)round.decision.unshift(queueStatus);
                if (!plan)round.decision.push('No action: ' + (state.building ? state.buildNote:'No eligible action'));
                engines.roundMonitor.event(round, 'CHOSEN', round.choice);
                state.decision = plan ? (manual || state.dry ? 'Would: ' : 'Plan: ') + plan.label : (state.building ? state.buildNote : 'No action needed.');
                if (manual || state.dry || !plan) {
                    if (!manual && !state.dry && (date.ticksElapsed < engines.lifecycle.lastIdleSave || date.ticksElapsed - engines.lifecycle.lastIdleSave >= 512)){
                        engines.lifecycle.lastIdleSave = date.ticksElapsed;
                        engines.parkStorage.persistPark();
                    }
                    engines.roundMonitor.outcome(round, plan ? 'Preview only':'No action');
                    engines.roundMonitor.event(round, 'NO EXECUTION', plan ? 'Analysis mode':'No eligible action');
                    if (manual || state.log[0] !== state.decision) engines.roundMonitor.log(state.decision);
                } else {
                    dispatch(plan);
                }
                engines.mainWindow.refresh();
            }
            if(!engines.scenarioLearning.autonomous())plan=engines.scenarioLearning.manage(state.snapshot,manual);
            else if (reviewOnly){
                if (preplanned)plan = preplanned; else{
                    state.trace = [];
                    plan = engines.maintenancePlanner.maintenancePlan(state.snapshot, manual, true);
                }
            }else plan = engines.decision.decide(state.snapshot, manual, completedPlan);
            if (plan === engines.workScheduler.PLAN_PENDING){
                pendingCompletion={round:round,epoch:epoch,generation:generation,complete:completedPlan,pausedTicks:0,serviceSinceSlice:false,nextCheckpoint:0};
                engines.roundMonitor.outcome(round, 'Searching sites');
                engines.mainWindow.refresh();
                return;
            }
            completedPlan(plan);
        } catch (e) {
            engines.roundMonitor.event(engines.roundMonitor.latestRound(), 'ERROR', String(e));
            engines.roundMonitor.outcome(engines.roundMonitor.latestRound(), 'Error');
            engines.lifecycle.fail(e);
        }
    }

    function decisionInterval(){
        // Foundation is a short special phase; the ride quota and money/land
        // validation are unchanged. Back off when repeated searches found nothing.
        if (engines.runtimeJobs.slicedRuntime && engines.moduleSettings.autoBuild() && engines.inventory.catalogState && !engines.inventory.catalogState.ready && state.noSiteRounds < 3)
        return [120, 32, 12][state.profile];
        if (engines.runtimeJobs.slicedRuntime && engines.moduleSettings.autoBuild() && state.profile === 2 && (state.constructionMisses > 0 || state.rideDryRounds >= 2 || state.coasterSearchRounds >= 2))return 24;
        var base=engines.config.PROFILES[state.profile].ticks, s=state.snapshot;
        if(!s)return base;
        var urgency=engines.scenario.scenarioGrowthNeeded(s)||engines.scenario.ratingRisk()===2;
        var demand=Math.sqrt(Math.max(0,s.guests||0)/500);
        var delay=base*(urgency ? .55:1)/(1+demand*.35);
        if(state.noSiteRounds>3)delay*=1+Math.min(.5,state.noSiteRounds/16);
        if(engines.workScheduler.perf.last>8)delay*=1.5;
        return Math.max(24,Math.min(1200,Math.round(delay)));
    }

    function tick() {
        // Observe an abandoned proposal even while automation is stopped.
        engines.progressWatchdog.pump();
        try{engines.scenarioLearning.sample(false);}catch(e){console.log('[Park AI] Scenario observer: '+String(e));}
        if (!engines.inventory.catalogState && engines.lifecycle.supported())engines.inventory.ensureCatalog(true);
        if (engines.lifecycle.supported() && !engines.updateCheck.updateStarted)engines.updateCheck.checkUpdateOnce();
        if(date.ticksElapsed%16===0&&engines.lifecycle.supported())engines.incidentRecovery.poll();
        // Live measurements are sampled before geometry observation; both run while AI is stopped.
        engines.liveRideObserver.pump();
        if(date.ticksElapsed%16===0&&engines.lifecycle.supported()){engines.trainingAcademy.pump();try{engines.trainingWindow.refresh();}catch(e){/* UI must not interrupt central scheduling. */}}
        engines.engineCoordinator.observe();
        if(date.ticksElapsed%512===0)engines.knowledgeWindow.refreshThrottled();
        // Passive track learning also runs while the construction AI is stopped.
        if(date.ticksElapsed % 4 === 0 && engines.lifecycle.supported() && !context.paused)engines.trackObserver.pump();
        if(date.ticksElapsed%32===0&&engines.lifecycle.supported()&&!context.paused)engines.renovationLearning.pump();
        if (parked&&(parked.pending.epoch!==state.epoch||parked.pending.generation!==state.generation||!state.running))cancelSuspended("Park or automation changed");
        if (!state.running){
            if (engines.moduleSettings.autoBuild() && engines.lifecycle.supported() && !context.paused && engines.libraryJobs.libraryJobs.length)engines.libraryJobs.pumpLibrary();
            return;
        }
        if (!engines.lifecycle.supported()) {
            engines.lifecycle.stop('Stopped: single-player parks only.');
            return;
        }
        if (context.paused) return;
        if (engines.scenario.scenarioObjective().status === 'failed'){
            engines.lifecycle.stop('Scenario failed: automation stopped; native objective result preserved.');
            return;
        }
        // Observation/training mode runs only safe management, never construction.
        if(!engines.scenarioLearning.autonomous()){
            if(state.busy||engines.workScheduler.buildContinuation)return;
            if(date.ticksElapsed-state.lastTick>=Math.min(64,decisionInterval())){
                state.lastTick=date.ticksElapsed;
                if(engines.scenarioLearning.operation()===2){state.snapshot=engines.parkAnalysis.analyse();state.decision='Observing only';engines.mainWindow.refresh();}
                else cycle(false);
            }
            return;
        }
        engines.engineCoordinator.poll();
        if(parked&&!state.busy&&!engines.workScheduler.buildContinuation)resumeSuspended();
        if (engines.moduleSettings.autoBuild() && engines.runtimeJobs.slicedRuntime && date.ticksElapsed % 4 === 0){
            engines.spaceAtlas.pumpSpaceAtlas(16);
            if(!engines.workScheduler.buildContinuation&&!engines.trainingAcademy.active()&&(!state.busy||engines.progressWatchdog.planningOwned())){
                try{
                    var networkSnapshot=state.snapshot||engines.parkAnalysis.analyse();
                    var liveNetwork=Object.assign({},networkSnapshot,{cash:park.cash,noMoney:park.getFlag('noMoney')});
                    engines.networkExpansion.pump(state.expansionProject&&state.expansionProject.repair?engines.expansionProject.available(liveNetwork):engines.reserves.projectBudget(liveNetwork));
                }catch(e){engines.roundMonitor.log('Network background: '+String(e));}
            }
        }
        if (engines.workScheduler.planningContinuation){
            // A foreground *proposal* may be abandoned safely; never cancel
            // an executed native construction or its rollback journal here.
            var pendingRound=engines.roundMonitor.latestRound(),nowReview=date.ticksElapsed;
            if(!state.dry&&engines.moduleSettings.autoReview()&&!engines.workScheduler.buildContinuation&&nowReview-state.lastReviewTick>=64){
                state.lastReviewTick=nowReview;
                var priorTrace=state.trace;state.trace=[];
                try{
                    var urgent=engines.incidentRecovery.plan()||engines.maintenancePlanner.maintenancePlan(engines.parkAnalysis.analyse(),false,true);
                    if(urgent){
                        if(pendingRound){
                            pendingRound.choice='Interrupted for ride recovery';pendingRound.decision=priorTrace.slice();
                            engines.roundMonitor.event(pendingRound,'RECOVERY PRIORITY','Proposal interrupted for measured ride recovery');
                            engines.roundMonitor.outcome(pendingRound,'Recovery priority');
                        }
                        engines.workScheduler.cancelPlanning();
                        cycle(false,true,urgent);
                        return;
                    }
                }catch(e){engines.roundMonitor.log('Recovery checkpoint error: '+String(e));}
                state.trace=priorTrace;
            }
            var planningLimit=[2000,1600,1200][state.profile];
            var current=pendingCompletion&&pendingCompletion.round===pendingRound?pendingCompletion:null;
            var age=pendingRound?date.ticksElapsed-pendingRound.tick-(current?current.pausedTicks:0):0;
            var deadline=!!(pendingRound&&age>=planningLimit&&(!current||age>=current.nextCheckpoint));
            // Do not wait for an entire expensive search to finish if an
            // independently validated background project is already actionable.
            // At rotation, reconsider completed local proposals and management.
            var pending=pendingCompletion;
            if(pending&&pending.round===pendingRound&&pending.epoch===state.epoch&&pending.generation===state.generation&&
                !state.dry&&pendingRound.mode==='LIVE'&&!engines.workScheduler.buildContinuation&&
                (deadline||date.ticksElapsed%32===0&&(engines.networkExpansion.hasReady()||engines.landSearchState.hasReady()))){
                var oldTrace=state.trace, recovered=null, fresh;
                try{
                    fresh=engines.parkAnalysis.analyse();
                    state.trace=[];
                    var ready=engines.investmentDecision.readyChoice(fresh,engines.reserves.projectBudget(fresh),!deadline);
                    var comparison=state.trace.slice();
                    if(ready||deadline)recovered=engines.decision.decide(fresh,false,null,{build:ready});
                    if(recovered)state.trace=state.trace.concat(comparison,oldTrace);
                    else state.trace=oldTrace;
                }catch(e){state.trace=oldTrace;engines.roundMonitor.log('Proposal handoff: '+String(e));}
                if(recovered&&engines.engineCoordinator.allowed(recovered)&&!pending.serviceSinceSlice){
                    // Fresh management found while comparing a ready project is
                    // a service interlude, NOT a reason to throw the search away.
                    if(serviceInterlude({lane:recovered.action,plan:recovered,trace:state.trace})){if(parked)parked.trace=oldTrace;return;}
                }
                if(recovered&&engines.engineCoordinator.allowed(recovered)){
                    // Give the resumed search at least one work unit first.
                    state.trace=oldTrace;recovered=null;
                }
                if(recovered){
                    engines.workScheduler.cancelPlanning();
                    state.snapshot=fresh;state.lastTick=date.ticksElapsed;
                    engines.roundMonitor.event(pendingRound,deadline?'DEADLINE HANDOFF':'READY HANDOFF',recovered.label);
                    try{pending.complete(recovered);}catch(e){engines.lifecycle.fail(e);}
                    return;
                }
            }
            if(current&&deadline&&pendingRound.mode==='LIVE'&&!state.dry){
                // A real, resumable foreground search is not a failed build just
                // because its cooperative review budget elapsed. Keep its memo and
                // rotate internally. Recheck ready proposals at another checkpoint.
                current.nextCheckpoint=age+Math.max(128,planningLimit);
                engines.roundMonitor.event(pendingRound,'PLANNING CHECKPOINT','No executable proposal yet; active search retained');
                deadline=false;
            }
            if(pendingRound&&pendingRound.mode==='LIVE'&&!state.dry&&deadline&&!engines.workScheduler.buildContinuation){
                pendingCompletion=null;
                engines.workScheduler.cancelPlanning();
                engines.growthPolicy.notePlacementRound(null,[]);
                if(state.buildNote.indexOf('Finding owned path')!==0)state.cursor=(state.cursor+512)%(map.size.x*map.size.y);
                state.buildNote='Planning budget reached; rotate candidates and resume growth';
                state.decision=state.buildNote;
                pendingRound.choice='Deferred search';pendingRound.decision=state.trace.slice();
                engines.roundMonitor.event(pendingRound,'PLANNING DEFERRED',state.buildNote+' ('+planningLimit+' game ticks; not a construction failure)');
                engines.roundMonitor.outcome(pendingRound,'Planning rotated');
                state.lastTick=date.ticksElapsed;
                engines.lifecycle.finish();
                return;
            }
            if(current&&!current.serviceSinceSlice&&!state.dry){
                var service=engines.engineCoordinator.take();
                if(service&&serviceInterlude(service))return;
            }
            if (engines.moduleSettings.autoBuild() && engines.backgroundScheduler.backgroundPending() && engines.backgroundScheduler.shouldYield()){
                engines.backgroundScheduler.pumpBackground();
                return;
            }
            var q = engines.workScheduler.planningContinuation;
            engines.workScheduler.planningContinuation = null;
            if (q.epoch !== state.epoch || q.generation !== state.generation){
                engines.progressWatchdog.completed();
                state.busy = false;
                return;
            }
            try{
                q.fn();
                if(current)current.serviceSinceSlice=false;
                engines.progressWatchdog.pump();
                if (engines.workScheduler.planningContinuation && date.ticksElapsed % 8 === 0)engines.mainWindow.refresh();
            }catch (e){
                engines.workScheduler.cancelPlanning();
                state.busy = false;
                engines.mapSurvey.tileCache = null;
                engines.designCache.activeDesign = null;
                engines.lifecycle.fail(e);
            }
            return;
        }
        if (engines.workScheduler.buildContinuation){
            var resume = engines.workScheduler.buildContinuation;
            engines.workScheduler.buildContinuation = null;
            resume();
            return;
        }
        if (state.busy)return;
        var now = date.ticksElapsed;
        if (now < state.lastTick) {
            engines.lifecycle.resetPark();
            return;
        }
        // Independent, fast recovery pass; no build-site search required.
        if (!state.dry && engines.moduleSettings.autoReview() && now - state.lastReviewTick >= 16){
            state.lastReviewTick = now;
            var previous = state.trace;
            state.trace = [];
            try{
                var care = engines.incidentRecovery.plan() || engines.maintenancePlanner.maintenancePlan(engines.parkAnalysis.analyse(), false, true) || engines.adaptiveQueue.plan();
                if (care){
                    cycle(false, true, care);
                    return;
                }
            }catch (e){
                engines.roundMonitor.log('Recovery check error: ' + String(e));
            }
            state.trace = previous;
        }
        if (engines.terrainRecovery.pump())return;
        if (!state.dry && engines.scenario.ratingRisk() === 2 && now - state.lastTick >= Math.min(80, engines.config.PROFILES[state.profile].ticks)){
            var priorRisk = state.trace;
            state.trace = [];
            try{
                var ss = engines.parkAnalysis.analyse(), guardStaff = engines.staffing.staffingPlan(ss);
                if (guardStaff){
                    cycle(false, true, guardStaff);
                    return;
                }
                var guardPrice = engines.pricing.pricePlan(ss);
                if (guardPrice){
                    cycle(false, true, guardPrice);
                    return;
                }
            }catch (e){
                engines.roundMonitor.log('Scenario rating check deferred: ' + String(e));
            }
            state.trace = priorRisk;
        }
        if (engines.moduleSettings.autoBuild() && engines.backgroundScheduler.backgroundPending() && now - state.lastTick >= decisionInterval() && !engines.backgroundScheduler.backgroundTurn){
            engines.backgroundScheduler.backgroundTurn = true;
            engines.backgroundScheduler.pumpBackground();
            return;
        }
        engines.backgroundScheduler.backgroundTurn = false;
        if (now - state.lastTick < decisionInterval()) {
            if(!state.dry){
                var idleService=engines.engineCoordinator.take();
                if(idleService){
                    state.trace=idleService.trace;
                    engines.engineCoordinator.dispatched(idleService.lane);
                    cycle(false,true,idleService.plan);
                    return;
                }
            }
            if (!state.dry && state.marketing && now - state.lastMarketingCheck >= 128){
                state.lastMarketingCheck = now;
                var priorAds = state.trace;
                state.trace = [];
                try{
                    engines.scenario.observeGrowth();
                    var ad = engines.marketing.marketingPlan(engines.parkAnalysis.analyse());
                    if (ad){
                        cycle(false, true, ad);
                        return;
                    }
                }catch (e){
                    engines.roundMonitor.log('Marketing check deferred: ' + String(e));
                }
                state.trace = priorAds;
            }
            if (!state.dry && engines.moduleSettings.pricingEnabled() && now - state.lastPriceCheck >= 32){
                state.lastPriceCheck = now;
                var prior = state.trace;
                state.trace = [];
                try{
                    var pr = engines.pricing.pricePlan(engines.loanRepayment.financeSnapshot());
                    if (pr){
                        cycle(false, true, pr);
                        return;
                    }
                }catch (e){
                    engines.roundMonitor.log('Pricing check deferred: ' + String(e));
                }
                state.trace = prior;
            }
            if (engines.moduleSettings.autoBuild() && engines.backgroundScheduler.backgroundPending()){
                engines.backgroundScheduler.pumpBackground();
                if (now % 16 === 0)engines.mainWindow.refresh();
            }
            return;
        }
        state.lastTick = now;
        cycle(false);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        cycle: cycle,
        tick: tick,
        cancelSuspended: cancelSuspended
    });
}
